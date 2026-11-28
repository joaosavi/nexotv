import express, { Express, Router, Request, Response, NextFunction } from 'express';
import rateLimit from 'express-rate-limit';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import env from '../config/env';
import { makeLogger } from '../utils/logger';
import { tryParseConfigToken, encryptConfig } from '../utils/cryptoConfig';
import createAddon from '../addon/builder';
import { orderGroups } from '../addon/M3UEPGAddon';
import { applyCuration } from '../curation/apply';
import { isLogoFile, isProfileName, parseProfile, LIMITS } from '../curation/schema';
import * as store from '../curation/store';

const log = makeLogger();

/**
 * Curation routes for self-hosted instances. Nothing is mounted unless CURATION_DIR
 * is set, so on the public instance /curation/... falls through to the token
 * router exactly as before. The editor and its API also need
 * CURATION_EDITOR_PASSWORD (12 characters or more).
 */
export function mountCuration(app: Express) {
    if (!env.CURATION_DIR) return;
    const router = Router();

    // Public: Stremio loads curated logos from here
    router.get('/curation/:profile/logos/:file', (req, res) => {
        const file = store.logoPath(req.params.profile, req.params.file);
        if (!file) return res.status(404).json({ error: 'Not found' });
        res.setHeader('Cache-Control', 'public, max-age=3600');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.type(file.endsWith('.png') ? 'image/png' : 'image/webp');
        fs.createReadStream(file).pipe(res);
    });

    if (env.CURATION_EDITOR_PASSWORD) {
        mountEditorPage(router);
        router.use('/curation/api', editorApi());
    }
    router.use('/curation', (_req, res) => res.status(404).json({ error: 'Not found' }));
    app.use(router);
    log.info(`[CURATION] Profiles in ${env.CURATION_DIR}; editor ${env.CURATION_EDITOR_PASSWORD ? 'on' : 'off'}`);
}

// Resolve in both dev (src/routes) and prod (dist/src/routes)
const isDist = __dirname.split(path.sep).includes('dist');
const EDITOR_DIST = isDist
    ? path.join(__dirname, '..', '..', '..', '..', 'frontend', 'dist-editor')
    : path.join(__dirname, '..', '..', '..', 'frontend', 'dist-editor');

function mountEditorPage(router: Router) {
    router.use('/curation/editor/assets', express.static(path.join(EDITOR_DIST, 'assets'), { fallthrough: false }));
    router.get('/curation/editor', (_req, res) => {
        const index = path.join(EDITOR_DIST, 'index.html');
        if (!fs.existsSync(index)) return res.status(503).send('Editor not built. Run: pnpm --filter frontend build');
        res.sendFile(index);
    });
}

function safeEqual(a: string, b: string) {
    const ha = crypto.createHash('sha256').update(a).digest();
    const hb = crypto.createHash('sha256').update(b).digest();
    return crypto.timingSafeEqual(ha, hb);
}

/** Ten wrong passwords per IP every 15 minutes; right ones do not count. */
const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    skipSuccessfulRequests: true,
    standardHeaders: true,
    legacyHeaders: false,
    validate: false,
    message: { error: 'Too many wrong passwords. Wait 15 minutes.' },
});

/**
 * Forty wrong passwords in total every 15 minutes, whatever address they claim:
 * X-Forwarded-For is trusted (trust proxy), so an instance without a proxy in
 * front could otherwise get a fresh per-IP bucket on every request.
 */
const globalLoginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 40,
    skipSuccessfulRequests: true,
    keyGenerator: () => 'curation-editor',
    standardHeaders: false,
    legacyHeaders: false,
    validate: false,
    message: { error: 'Too many wrong passwords. Wait 15 minutes.' },
});

// Bearer token, not cookies or Basic auth: the browser never sends it on its own,
// so another site cannot make the editor's browser call this API.
function requirePassword(req: Request, res: Response, next: NextFunction) {
    const header = req.headers.authorization ?? '';
    const given = header.startsWith('Bearer ') ? header.slice(7) : '';
    if (!given || !env.CURATION_EDITOR_PASSWORD || !safeEqual(given, env.CURATION_EDITOR_PASSWORD)) {
        return res.status(401).json({ error: 'Wrong password.' });
    }
    next();
}

function profileParam(req: Request, res: Response): string | null {
    const name = req.params.name;
    if (!isProfileName(name)) {
        res.status(400).json({ error: 'Profile names use lowercase letters, digits and dashes (up to 40).' });
        return null;
    }
    return name;
}

/** Accepts an addon URL (…/<token>/manifest.json) or the bare token. */
export function tokenFromAddonUrl(input: unknown): string | null {
    if (typeof input !== 'string') return null;
    const value = input.trim().replace(/^stremio:\/\//i, 'https://');
    if (!value) return null;
    let p = value;
    try {
        p = new URL(value).pathname;
    } catch {
        // A bare token
    }
    const parts = p.split('/').filter(Boolean);
    if (parts[parts.length - 1] === 'manifest.json') parts.pop();
    const token = parts.length ? decodeURIComponent(parts[parts.length - 1]) : '';
    return token.length >= 4 ? token : null;
}

async function loadSource(addonUrl: unknown) {
    const token = tokenFromAddonUrl(addonUrl);
    if (!token) throw new Error('Paste the addon URL of an install (it ends in /manifest.json).');
    let config: any;
    try {
        config = tryParseConfigToken(token);
    } catch {
        throw new Error('That addon URL was not made by this server, or CONFIG_SECRET changed.');
    }
    delete config.curation;
    config.provider = config.provider || 'xtream';
    const iface = await createAddon(config);
    const addon = iface.addonInstance;
    await addon.ensureDataLoaded();
    const channels: any[] = addon.channels;
    if (!channels.length) throw new Error('The install has no channels right now. Run its source check on the configure page.');
    return { config, addon, channels, groups: orderGroups(channels, addon.groupOrder, addon.providerName === 'iptv-org') };
}

function baseUrl(req: Request) {
    return `${req.protocol}://${req.get('host')}`;
}

function editorApi(): Router {
    const api = Router();
    api.use(globalLoginLimiter, loginLimiter, requirePassword);

    api.get('/session', (_req, res) => res.json({ ok: true, limits: LIMITS }));

    api.get('/profiles', (_req, res) => res.json(store.listProfiles()));

    api.get('/profiles/:name', (req, res) => {
        const name = profileParam(req, res);
        if (!name) return;
        const json = store.readProfileJson(name);
        if (json === null) return res.status(404).json({ error: 'No profile with that name.' });
        res.json({ profile: json, logos: store.listLogos(name) });
    });

    api.put('/profiles/:name', (req, res) => {
        const name = profileParam(req, res);
        if (!name) return;
        const result = store.saveProfile(name, req.body);
        if ('errors' in result) return res.status(422).json({ error: 'The profile has errors.', errors: result.errors });
        res.json({ ok: true });
    });

    api.put('/profiles/:name/logos/:file',
        express.raw({ type: ['image/png', 'image/webp'], limit: LIMITS.logoBytes }),
        (req, res) => {
            const name = profileParam(req, res);
            if (!name) return;
            if (!isLogoFile(req.params.file)) return res.status(400).json({ error: 'Use a lowercase .png or .webp file name.' });
            if (!Buffer.isBuffer(req.body)) return res.status(415).json({ error: 'Send the image as image/png or image/webp.' });
            const result = store.saveLogo(name, req.params.file, req.body);
            if ('error' in result) return res.status(422).json({ error: result.error });
            res.json({ ok: true, url: `${baseUrl(req)}/curation/${name}/logos/${req.params.file}` });
        });

    api.delete('/profiles/:name/logos/:file', (req, res) => {
        const name = profileParam(req, res);
        if (!name) return;
        if (!store.deleteLogo(name, req.params.file)) return res.status(404).json({ error: 'No logo with that name.' });
        res.json({ ok: true });
    });

    // Provider channels of an install, before any curation, for the editor's lists
    api.post('/source', async (req, res) => {
        try {
            const { channels, groups, addon } = await loadSource(req.body?.addonUrl);
            const counts = new Map<string, number>();
            for (const c of channels) {
                const g = String(c.category || c.attributes?.['group-title'] || '').trim();
                counts.set(g, (counts.get(g) ?? 0) + 1);
            }
            res.json({
                provider: addon.providerName,
                groups: groups.map(g => ({ name: g, channels: counts.get(g) ?? 0 })),
                channels: channels.map(c => ({
                    name: String(c.name ?? ''),
                    group: String(c.category || c.attributes?.['group-title'] || '').trim(),
                    logo: addon.channelLogo(c) ?? null,
                })),
            });
        } catch (e: any) {
            res.status(400).json({ error: e.message });
        }
    });

    // The result of a profile (saved or not) on an install, without saving anything
    api.post('/preview', async (req, res) => {
        const parsed = parseProfile(req.body?.profile);
        if ('errors' in parsed) return res.status(422).json({ error: 'The profile has errors.', errors: parsed.errors });
        const name = isProfileName(req.body?.name) ? req.body.name : 'preview';
        try {
            const { channels, groups, addon } = await loadSource(req.body?.addonUrl);
            const base = baseUrl(req);
            const list = applyCuration(channels, groups, parsed.profile, {
                idPrefix: addon.idPrefix,
                logoUrl: logo => /^https?:\/\//i.test(logo) ? logo : `${base}/curation/${name}/logos/${encodeURIComponent(logo)}`,
            });
            const counts = new Map<string, number>();
            for (const c of list.channels) counts.set(c.category as string, (counts.get(c.category as string) ?? 0) + 1);
            res.json({
                genres: list.genres.map(g => ({ name: g, channels: counts.get(g) ?? 0 })),
                report: list.report,
            });
        } catch (e: any) {
            res.status(400).json({ error: e.message });
        }
    });

    // An addon URL for the same install with the profile applied
    api.post('/install-link', (req, res) => {
        const name = req.body?.name;
        if (!isProfileName(name)) return res.status(400).json({ error: 'Choose a saved profile first.' });
        const token = tokenFromAddonUrl(req.body?.addonUrl);
        let config: any;
        try {
            if (!token) throw new Error();
            config = tryParseConfigToken(token);
        } catch {
            return res.status(400).json({ error: 'Paste the addon URL of an install (it ends in /manifest.json).' });
        }
        const json = JSON.stringify({ ...config, curation: name });
        const next = encryptConfig(json) ?? Buffer.from(json).toString('base64url');
        res.json({ url: `${baseUrl(req)}/${next}/manifest.json` });
    });

    return api;
}
