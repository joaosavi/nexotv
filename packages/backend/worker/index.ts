import { handleAsNodeRequest } from 'cloudflare:node';
import { DurableObject } from 'cloudflare:workers';
import express from 'express';
import { storage } from './database';
import { providerCache, serveSmallInstall } from './cache';
import { useProviderCache } from '../src/utils/providerCache';
import { jsonBody } from '../src/middleware/jsonBody';
import { createHash } from 'node:crypto';
import config from '../src/config/env';
import { withGuideCache } from '../src/curation/guides';
import api from '../src/routes/api';
import pages from '../src/routes/pages';
import stremio from '../src/routes/stremio';
import { mountCustomize } from '../src/routes/customize';
import { isCustomizeActive } from '../src/customize/store';
import { version } from '../package.json';
import playlists from '../../../config/public-playlists.json';

interface Env {
    ASSETS: Fetcher;
    IP_LIMIT: RateLimit;
    CONFIGS: DurableObjectNamespace<Configurations>;
}

useProviderCache(providerCache);
const app = express();
app.set('trust proxy', 1);
app.use(jsonBody());
app.use((_req, res, next) => {
    res.set('X-App', 'NexoTV');
    res.set('Access-Control-Allow-Origin', '*');
    res.set('Access-Control-Allow-Headers', '*');
    res.set('Cache-Control', 'no-store');
    next();
});
app.get('/health', (_req, res) => res.json({ status: 'OK', version }));
app.get('/api/public-playlists', (_req, res) => res.json(playlists));
app.use(api);
app.use(pages);
mountCustomize(app);
app.use(stremio);
app.use((_req, res) => res.status(404).json({ error: 'Not found' }));
app.use(((err, _req, res, _next) => {
    if (!res.headersSent) res.status(500).json({ error: 'Internal server error' });
}) as express.ErrorRequestHandler);
app.listen(7000);

export class Configurations extends DurableObject<Env> {
    fetch(request: Request) {
        return withGuideCache(() =>
            storage.run(this.ctx.storage.sql, () => handleAsNodeRequest(7000, request))
        );
    }
}

export default {
    async fetch(request: Request, env: Env) {
        const url = new URL(request.url);
        const path = url.pathname;
        const asset = (pathname: string) => env.ASSETS.fetch(new URL(pathname, url), request);
        if (path === '/' || /^\/(?:[^/]+\/)?configure(?:-iptv-org)?\/?$/.test(path)) {
            return asset('/index.html');
        }
        if (path === '/favicon.ico') return asset('/assets/logo.png');
        if (/^\/customize(?:\/|$)/i.test(path) && !/^\/customize\/api(?:\/|$)/i.test(path)) {
            if (!isCustomizeActive()) return new Response('Not found', { status: 404 });
            return asset(path.startsWith('/customize/assets/') ? path : '/customize/index.html');
        }

        const headers = new Headers(request.headers);
        headers.set('X-Forwarded-Proto', url.protocol.slice(0, -1));
        headers.set('X-Forwarded-For', headers.get('CF-Connecting-IP') || '127.0.0.1');
        if (config.IP_RATE_LIMIT_ENABLED) {
            const { success } = await env.IP_LIMIT.limit({ key: headers.get('X-Forwarded-For') });
            if (!success) return Response.json({ error: 'Too many requests' }, { status: 429 });
        }
        const forwarded = new Request(request, { headers });
        // Saved installs share the encrypted configuration database. Independent
        // installs get separate CPU budgets for playlist and XMLTV parsing.
        const token = path.split('/')[1];
        if (isCustomizeActive() && (/^\/customize\/api/i.test(path) || token.startsWith('cfg_'))) {
            return env.CONFIGS.getByName('customize').fetch(forwarded);
        }
        if (/^\/[^/]+\/(?:manifest|check)\.json$|^\/[^/]+\/(?:stream|catalog|meta|logo)\//.test(path)) {
            if (request.method === 'GET') {
                const hit = await serveSmallInstall(token, () => handleAsNodeRequest(7000, forwarded));
                if (hit) return hit;
            }
            const key = createHash('sha256').update(token).digest('hex');
            return env.CONFIGS.getByName(key).fetch(forwarded);
        }
        return handleAsNodeRequest(7000, forwarded);
    },
} satisfies ExportedHandler<Env>;
