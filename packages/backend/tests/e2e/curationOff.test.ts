/**
 * Guard for the public instance: with CURATION_DIR unset, every response must stay
 * byte-identical to the one recorded in tests/e2e/golden/curation-off.json.
 *
 * The golden file was recorded on the commit before curation existed. Rebuild it
 * only when a change to public responses is the point of the change:
 *   UPDATE_GOLDEN=1 pnpm --filter backend test curationOff
 *
 * The clock is frozen (Date only, timers stay real) so guide times and step
 * durations are fixed. The fake provider listens on a fixed port, because the
 * playlist URL seeds the channel ids, and requests carry a fixed Host. The
 * manifest's version field reads X.Y.Z, since releases change it on purpose.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import fs from 'fs';
import path from 'path';
import http from 'http';
import zlib from 'zlib';
import express from 'express';
import request from 'supertest';

vi.hoisted(() => {
    process.env.ALLOW_LOCAL_URLS = 'true';
    process.env.CACHE_ENABLED = 'false';
    process.env.IP_RATE_LIMIT_ENABLED = 'false';
    process.env.TOKEN_RATE_LIMIT_ENABLED = 'false';
    process.env.CONFIG_SECRET = '';
    process.env.CURATION_DIR = '';
    process.env.CURATION_EDITOR_PASSWORD = '';
});

import env from '../../src/config/env';
import apiRouter from '../../src/routes/api';
import pagesRouter from '../../src/routes/pages';
import stremioRouter from '../../src/routes/stremio';

const GOLDEN = path.join(__dirname, 'golden', 'curation-off.json');
const NOW = Date.parse('2026-11-28T15:30:00.000Z');
const H = 3600 * 1000;
const FIXTURE_PORT = 47391;

let base = '';
let server: http.Server;
let app: express.Express;

function xmltvTime(ms: number) {
    const d = new Date(ms);
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}00 +0000`;
}

function guide() {
    const rows = [['globo.br', ['Bom Dia', 'Jornal Hoje', 'Novela', 'Jornal Nacional']], ['espn.br', ['SportsCenter', 'NBA']]]
        .flatMap(([ch, titles]) => (titles as string[]).map((t, i) => {
            const start = NOW - H + i * H;
            return `<programme start="${xmltvTime(start)}" stop="${xmltvTime(start + H)}" channel="${ch}"><title>${t}</title><desc>${t} desc</desc></programme>`;
        }));
    return `<?xml version="1.0"?><tv><channel id="globo.br"/><channel id="espn.br"/>${rows.join('')}</tv>`;
}

function provider(req: http.IncomingMessage, res: http.ServerResponse) {
    const url = new URL(req.url || '/', 'http://fixture');
    if (url.pathname === '/list.m3u') {
        res.writeHead(200, { 'Content-Type': 'audio/x-mpegurl' });
        return res.end([
            `#EXTM3U url-tvg="${base}/epg.gz"`,
            '#EXTINF:-1 tvg-id="globo.br" tvg-logo="https://example.com/globo.png" group-title="Abertos",Globo HD',
            `${base}/live/globo.m3u8`,
            '#EXTINF:-1 tvg-id="espn.br" group-title="Esportes" http-user-agent="TiviMate/5",ESPN Brasil',
            `${base}/live/espn.m3u8`,
            '#EXTINF:-1 group-title="Esportes",SporTV 2',
            `${base}/live/sportv2.m3u8`,
            '#EXTINF:-1 group-title="Esportes",SporTV 2 HD',
            `${base}/live/sportv2hd.m3u8`,
            '#EXTINF:-1 group-title="Adultos",Hidden',
            `${base}/live/x.m3u8`,
        ].join('\n'));
    }
    if (url.pathname === '/epg.gz' || url.pathname === '/xmltv.php') {
        res.writeHead(200, { 'Content-Type': 'application/gzip' });
        return res.end(zlib.gzipSync(guide()));
    }
    if (url.pathname === '/player_api.php') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        if (url.searchParams.get('action') === 'get_live_categories') {
            return res.end(JSON.stringify([{ category_id: '2', category_name: 'Noticias' }, { category_id: '1', category_name: 'Abertos' }]));
        }
        return res.end(JSON.stringify([
            { stream_id: 101, name: 'Globo HD', category_id: '1', epg_channel_id: 'globo.br', stream_icon: 'https://example.com/globo.png' },
            { stream_id: 102, name: 'Globo HD+', category_id: '1', epg_channel_id: 'globo.br', stream_icon: '' },
            { stream_id: 103, name: 'GloboNews', category_id: '2', epg_channel_id: '', stream_icon: '' },
        ]));
    }
    res.writeHead(404);
    res.end();
}

beforeAll(async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW });
    server = http.createServer(provider);
    // Fixed port: the playlist URL is part of the cache key, which seeds every channel id
    await new Promise<void>(resolve => server.listen(FIXTURE_PORT, '127.0.0.1', resolve));
    const address = server.address();
    if (address === null || typeof address === 'string') throw new Error('fixture server has no port');
    base = `http://127.0.0.1:${address.port}`;

    // The same router order as server.ts. The curation router does not exist before
    // the feature, so it is optional here.
    app = express();
    app.use(express.json({ limit: '512kb' }));
    app.use(apiRouter);
    app.use(pagesRouter);
    const curation = await import('../../src/routes/curation').catch(() => null);
    if (curation) curation.mountCuration(app);
    app.use(stremioRouter);
    app.use('*', (_req, res) => res.status(404).json({ error: 'Not found' }));
});

afterAll(async () => {
    vi.useRealTimers();
    await new Promise<void>(resolve => server.close(() => resolve()));
});

const token = (config: Record<string, unknown>) => Buffer.from(JSON.stringify(config)).toString('base64url');

interface Shot { path: string; status: number; type: string; body: string }

async function shot(p: string): Promise<Shot> {
    // A fixed Host keeps supertest's random port out of configureUrl
    const res = await request(app).get(p).set('Host', 'nexotv.test');
    return {
        path: p,
        status: res.status,
        type: String(res.headers['content-type'] ?? ''),
        // The manifest carries the package version, which every release changes
        body: (res.text ?? '').replace(/"version":"\d+\.\d+\.\d+"/g, '"version":"X.Y.Z"'),
    };
}

/** Every route a client reaches for one install. */
async function installShots(label: string, config: Record<string, unknown>): Promise<Shot[]> {
    const t = token(config);
    const shots = [
        await shot(`/${t}/manifest.json`),
        await shot(`/${t}/catalog/tv/iptv_channels.json`),
        await shot(`/${t}/catalog/tv/iptv_channels/search=globo.json`),
        await shot(`/${t}/check.json`),
    ];
    const metas: Array<{ id: string; genres: string[] }> = JSON.parse(shots[1].body).metas;
    for (const genre of [...new Set(metas.map(m => m.genres[0]))]) {
        shots.push(await shot(`/${t}/catalog/tv/iptv_channels/genre=${encodeURIComponent(genre)}.json`));
    }
    for (const m of metas) {
        shots.push(await shot(`/${t}/meta/tv/${m.id}.json`));
        shots.push(await shot(`/${t}/stream/tv/${m.id}.json`));
    }
    // The token is part of the paths and of configureUrl; name the install instead
    return shots.map(s => ({ ...s, path: s.path.replace(t, `<${label}>`), body: s.body.split(t).join(`<${label}>`) }));
}

const INSTALLS: Array<[string, Record<string, unknown>]> = [
    ['m3u', { provider: 'm3u', m3uUrl: '/list.m3u', enableEpg: true, catalogName: 'Home' }],
    ['m3u-square', { provider: 'm3u', m3uUrl: '/list.m3u', posterShape: 'square' }],
    ['xtream', { provider: 'xtream', xtreamUrl: '', xtreamUsername: 'user', xtreamPassword: 'secret', enableEpg: true }],
];

function withBase(config: Record<string, unknown>) {
    const c = { ...config };
    if (typeof c.m3uUrl === 'string') c.m3uUrl = base + c.m3uUrl;
    if (c.provider === 'xtream') c.xtreamUrl = base;
    return c;
}

async function allShots(): Promise<Shot[]> {
    const out: Shot[] = [
        await shot('/manifest.json'),
        await shot('/api/capabilities'),
        await shot('/api/addon-info'),
        await shot('/curation/editor'),
        await shot('/curation/demo/logos/band.png'),
        await shot('/curation/api/profiles'),
    ];
    for (const [label, config] of INSTALLS) out.push(...await installShots(label, withBase(config)));
    env.EPG_NATIVE_ENABLED = true;
    try {
        out.push(...await installShots('m3u-native', withBase({ ...INSTALLS[0][1], catalogName: 'Guide' })));
        const t = token(withBase({ ...INSTALLS[0][1], catalogName: 'Guide' }));
        const day = await shot(`/${t}/catalog/tv/iptv_channels/date=2026-11-28.json`);
        out.push({ ...day, path: day.path.replace(t, '<m3u-native>') });
    } finally {
        env.EPG_NATIVE_ENABLED = false;
    }
    return out;
}

describe('responses without CURATION_DIR', () => {
    it('match the golden file byte for byte', async () => {
        const shots = await allShots();
        const text = JSON.stringify(shots, null, 1) + '\n';
        if (process.env.UPDATE_GOLDEN) {
            fs.mkdirSync(path.dirname(GOLDEN), { recursive: true });
            fs.writeFileSync(GOLDEN, text);
        }
        const golden = fs.readFileSync(GOLDEN, 'utf8');
        expect(shots.length).toBeGreaterThan(40);
        for (const [i, s] of shots.entries()) expect(s, s.path).toEqual(JSON.parse(golden)[i]);
        expect(text).toBe(golden);
    });

    it('ignore a curation profile in the token', async () => {
        for (const [label, config] of INSTALLS) {
            const plain = await installShots(label, withBase(config));
            const curated = await installShots(label, withBase({ ...config, curation: 'demo' }));
            expect(curated).toEqual(plain);
        }
    });
});
