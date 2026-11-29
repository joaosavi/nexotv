/**
 * Curation on a self-hosted instance, end to end: a fake provider, a real
 * CURATION_DIR on disk, the addon routes and the editor API, no mocks.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import request from 'supertest';
import express from 'express';

const DIR = vi.hoisted(() => {
    const nodeFs = require('fs');
    const nodeOs = require('os');
    const nodePath = require('path');
    const dir = nodeFs.mkdtempSync(nodePath.join(nodeOs.tmpdir(), 'nexotv-curation-'));
    process.env.ALLOW_LOCAL_URLS = 'true';
    process.env.CACHE_ENABLED = 'false';
    process.env.IP_RATE_LIMIT_ENABLED = 'false';
    process.env.TOKEN_RATE_LIMIT_ENABLED = 'false';
    process.env.CONFIG_SECRET = '';
    process.env.CURATION_DIR = dir;
    process.env.CURATION_EDITOR_PASSWORD = 'correct horse battery';
    return dir as string;
});

import apiRouter from '../../src/routes/api';
import stremioRouter from '../../src/routes/stremio';
import { mountCuration } from '../../src/routes/curation';

const PASSWORD = 'correct horse battery';
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]);

let base = '';
let server: http.Server;
let app: express.Express;

function provider(req: http.IncomingMessage, res: http.ServerResponse) {
    if (req.url?.startsWith('/list.m3u')) {
        res.writeHead(200, { 'Content-Type': 'audio/x-mpegurl' });
        return res.end([
            '#EXTM3U',
            '#EXTINF:-1 group-title="⚡ GLOBOS / ULTRA",GLOBO SP HD', `${base}/live/globo.m3u8`,
            '#EXTINF:-1 group-title="⚡ ABERTOS / ULTRA",BAND HDTV', `${base}/live/band.m3u8`,
            '#EXTINF:-1 group-title="⚡ SPORTV / ULTRA",SporTV HD', `${base}/live/sportv.m3u8`,
            '#EXTINF:-1 group-title="⚡ ADULTOS / ULTRA",Adulto', `${base}/live/x.m3u8`,
        ].join('\n'));
    }
    if (req.url?.startsWith('/variants.m3u')) {
        res.writeHead(200, { 'Content-Type': 'audio/x-mpegurl' });
        return res.end([
            '#EXTM3U',
            '#EXTINF:-1 tvg-id="band.br" group-title="Abertos",BAND HDTV', `${base}/live/band.m3u8`,
            '#EXTINF:-1 group-title="Abertos" http-user-agent="UA/2",BAND HDTV+', `${base}/live/band2.m3u8`,
            '#EXTINF:-1 group-title="Abertos",BAND HDTV UHD', `${base}/live/band4k.m3u8`,
            '#EXTINF:-1 group-title="Abertos",GLOBO SP HD', `${base}/live/globo.m3u8`,
            '#EXTINF:-1 group-title="Abertos",GLOBO SP UHD', `${base}/live/globo4k.m3u8`,
        ].join('\n'));
    }
    if (req.url?.startsWith('/guided.m3u')) {
        res.writeHead(200, { 'Content-Type': 'audio/x-mpegurl' });
        return res.end([
            '#EXTM3U',
            '#EXTINF:-1 group-title="Esportes",Prime Video', `${base}/live/prime.m3u8`,
            '#EXTINF:-1 tvg-id="globo.own" group-title="Abertos",GLOBO SP HD', `${base}/live/globo.m3u8`,
            '#EXTINF:-1 group-title="Abertos",BAND HDTV', `${base}/live/band.m3u8`,
            '#EXTINF:-1 group-title="Esportes",PREMIERE 2 HD', `${base}/live/p2.m3u8`,
            '#EXTINF:-1 group-title="Esportes",PREMIERE 2 UHD', `${base}/live/p2uhd.m3u8`,
            '#EXTINF:-1 tvg-id="espn.x" group-title="Esportes",ESPN', `${base}/live/espn.m3u8`,
            '#EXTINF:-1 tvg-id="sbt.own" group-title="Abertos",SBT HD', `${base}/live/sbt.m3u8`,
        ].join('\n'));
    }
    if (req.url?.startsWith('/own.xml')) return xmltv(res, [['globo.own', 'Jornal Nacional'], ['sbt.own', 'Programa do Ratinho']]);
    if (req.url?.startsWith('/extra.xml')) {
        extraHits++;
        return xmltv(res, [['band.extra', 'Jornal da Band'], ['premiere.extra', 'Flamengo x Palmeiras'], ['globo.own', 'Programa errado'], ['espn.x', 'Jogo de outro país']]);
    }
    if (req.url?.startsWith('/broken.xml')) {
        res.writeHead(500);
        return res.end();
    }
    res.writeHead(404);
    res.end();
}

let extraHits = 0;

/** XMLTV with one programme per channel, airing now. */
function xmltv(res: http.ServerResponse, shows: Array<[string, string]>) {
    const t = (ms: number) => new Date(ms).toISOString().replace(/[-:T]/g, '').slice(0, 14) + ' +0000';
    const now = Date.now();
    res.writeHead(200, { 'Content-Type': 'application/xml' });
    res.end('<?xml version="1.0"?><tv>' + shows.map(([id, title]) =>
        `<channel id="${id}"><display-name>${id}</display-name></channel>` +
        `<programme start="${t(now - 1800000)}" stop="${t(now + 1800000)}" channel="${id}"><title>${title}</title></programme>`,
    ).join('') + '</tv>');
}

function writeProfile(name: string, profile: unknown) {
    fs.mkdirSync(path.join(DIR, name), { recursive: true });
    const file = path.join(DIR, name, 'profile.json');
    fs.writeFileSync(file, JSON.stringify(profile));
    // Distinct mtime so the store sees the change even within one millisecond
    const t = new Date(Date.now() + Math.random() * 1e6);
    fs.utimesSync(file, t, t);
}

const PROFILE = {
    categories: [
        { name: 'Esportes', groups: ['⚡ SPORTV / ULTRA'] },
        { name: 'Abertos', groups: ['⚡ GLOBOS / ULTRA', '⚡ ABERTOS / ULTRA'] },
    ],
    hideGroups: ['⚡ ADULTOS / ULTRA'],
    channels: [{ name: 'Band', logo: 'band.png', sources: [{ match: 'BAND HDTV' }] }],
};

beforeAll(async () => {
    server = http.createServer(provider);
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (address === null || typeof address === 'string') throw new Error('fixture server has no port');
    base = `http://127.0.0.1:${address.port}`;
    app = express();
    app.use(express.json({ limit: '512kb' }));
    app.use(apiRouter);
    mountCuration(app);
    app.use(stremioRouter);
    writeProfile('casa', PROFILE);
    fs.mkdirSync(path.join(DIR, 'casa', 'logos'), { recursive: true });
    fs.writeFileSync(path.join(DIR, 'casa', 'logos', 'band.png'), PNG);
});

afterAll(async () => {
    await new Promise<void>(resolve => server.close(() => resolve()));
    fs.rmSync(DIR, { recursive: true, force: true });
});

const token = (config: Record<string, unknown>) => Buffer.from(JSON.stringify(config)).toString('base64url');
const install = (extra: Record<string, unknown> = {}) => token({ provider: 'm3u', m3uUrl: `${base}/list.m3u`, ...extra });
const get = (p: string) => request(app).get(p).set('Host', 'tv.example');
const auth = (r: request.Test, password = PASSWORD) => r.set('Authorization', `Bearer ${password}`);

describe('curated install', () => {
    it('orders genres by the profile and hides the hidden group', async () => {
        const manifest = (await get(`/${install({ curation: 'casa' })}/manifest.json`)).body;
        expect(manifest.catalogs[0].genres).toEqual(['All Channels', 'Esportes', 'Abertos']);
        const plain = (await get(`/${install()}/manifest.json`)).body.idPrefixes;
        expect(manifest.idPrefixes).toEqual([...plain, plain[0].replace(/^xc/, 'cu')]);
    });

    it('serves renamed channels with the curated logo from this host', async () => {
        const metas = (await get(`/${install({ curation: 'casa' })}/catalog/tv/iptv_channels.json`)).body.metas;
        expect(metas.map((m: any) => [m.name, m.genres[0]])).toEqual([
            // Band has a channel rule, so it leads its genre ahead of the provider order
            ['SporTV HD', 'Esportes'], ['Band', 'Abertos'], ['GLOBO SP HD', 'Abertos'],
        ]);
        const band = metas[1];
        expect(band.logo).toMatch(/^http:\/\/tv\.example\/curation\/casa\/logos\/band\.png\?v=\d+$/);
        expect(band.poster).toBe(band.logo);
        const meta = (await get(`/${install({ curation: 'casa' })}/meta/tv/${band.id}.json`)).body.meta;
        expect(meta.name).toBe('Band');
        const streams = (await get(`/${install({ curation: 'casa' })}/stream/tv/${band.id}.json`)).body.streams;
        expect(streams[0]).toMatchObject({ name: 'Band', url: `${base}/live/band.m3u8` });
    });

    it('sends no background with a curated logo, so the player does not stretch the logo over the screen', async () => {
        const metas = (await get(`/${install({ curation: 'casa' })}/catalog/tv/iptv_channels.json`)).body.metas;
        const band = metas.find((m: any) => m.name === 'Band');
        const sportv = metas.find((m: any) => m.name === 'SporTV HD');
        expect(band).not.toHaveProperty('background');
        expect(sportv.background).toBe(sportv.poster);
        const meta = (await get(`/${install({ curation: 'casa' })}/meta/tv/${band.id}.json`)).body.meta;
        expect(meta).not.toHaveProperty('background');
        expect(meta.logo).toBe(band.logo);
    });

    it('keeps the same channel ids as the uncurated install, so favourites survive', async () => {
        const plain = (await get(`/${install()}/catalog/tv/iptv_channels.json`)).body.metas.map((m: any) => m.id);
        const curated = (await get(`/${install({ curation: 'casa' })}/catalog/tv/iptv_channels.json`)).body.metas.map((m: any) => m.id);
        for (const id of curated) expect(plain).toContain(id);
    });

    it('serves the logo file as PNG and refuses paths outside the profile', async () => {
        const ok = await get('/curation/casa/logos/band.png');
        expect(ok.status).toBe(200);
        expect(ok.headers['content-type']).toBe('image/png');
        expect(ok.headers['x-content-type-options']).toBe('nosniff');
        for (const bad of ['/curation/casa/logos/..%2Fprofile.json', '/curation/casa/logos/missing.png', '/curation/..%2F..%2Fetc/logos/passwd.png']) {
            expect((await get(bad)).status).toBe(404);
        }
    });

    it('picks up an edited profile without a restart', async () => {
        const t = install({ curation: 'edit' });
        writeProfile('edit', { categories: [{ name: 'Primeiro', groups: ['⚡ ABERTOS / ULTRA'] }] });
        expect((await get(`/${t}/manifest.json`)).body.catalogs[0].genres[1]).toBe('Primeiro');
        writeProfile('edit', { categories: [{ name: 'Outro', groups: ['⚡ ABERTOS / ULTRA'] }] });
        expect((await get(`/${t}/manifest.json`)).body.catalogs[0].genres[1]).toBe('Outro');
    });

    it('reports the curation in check.json', async () => {
        const check = (await get(`/${install({ curation: 'casa' })}/check.json`)).body;
        expect(check.curation).toEqual({
            profile: 'casa', channels: 3, hiddenChannels: 1, renamedChannels: 1, mergedChannels: 0, mergedSources: 0, merges: [], unmatched: [],
        });
        expect((await get(`/${install()}/check.json`)).body).not.toHaveProperty('curation');
    });

    it('says in check.json why a broken profile file is not in use', async () => {
        const t = install({ curation: 'broken' });
        writeProfile('broken', { categories: [{ name: 'Ok', groups: ['⚡ ABERTOS / ULTRA'] }] });
        expect((await get(`/${t}/check.json`)).body.curation.error).toBeUndefined();
        fs.writeFileSync(path.join(DIR, 'broken', 'profile.json'), '{ not json');
        const t2 = new Date(Date.now() + 5e6);
        fs.utimesSync(path.join(DIR, 'broken', 'profile.json'), t2, t2);
        const check = (await get(`/${t}/check.json`)).body.curation;
        expect(check.error).toMatch(/^profile.json is not valid JSON/);
        expect(check.channels).toBe(4);
    });

    it('serves the plain catalog when the profile does not exist', async () => {
        const names = (await get(`/${install({ curation: 'nobody' })}/catalog/tv/iptv_channels.json`)).body.metas.map((m: any) => m.name);
        expect(names).toEqual(['GLOBO SP HD', 'BAND HDTV', 'SporTV HD', 'Adulto']);
    });
});

describe('curation editor API', () => {
    it('refuses calls without the right password', async () => {
        expect((await get('/curation/api/profiles')).status).toBe(401);
        expect((await auth(get('/curation/api/profiles'), 'wrong password!!')).status).toBe(401);
        expect((await request(app).get('/curation/api/profiles').set('Authorization', `Basic ${Buffer.from(`x:${PASSWORD}`).toString('base64')}`)).status).toBe(401);
    });

    it('lists, reads and saves profiles, and rejects invalid ones with every error', async () => {
        const list = (await auth(get('/curation/api/profiles'))).body;
        expect(list.map((p: any) => p.name)).toContain('casa');
        expect((await auth(get('/curation/api/profiles/casa'))).body.logos).toEqual(['band.png']);

        const bad = await auth(request(app).put('/curation/api/profiles/novo')).send({ categories: [{ name: '' }], otherGroups: 'x' });
        expect(bad.status).toBe(422);
        expect(bad.body.errors).toHaveLength(2);
        expect(fs.existsSync(path.join(DIR, 'novo'))).toBe(false);

        const good = await auth(request(app).put('/curation/api/profiles/novo')).send({ otherGroups: 'hide', categories: [{ name: 'Só esporte', groups: ['⚡ SPORTV / ULTRA'] }] });
        expect(good.status).toBe(200);
        const saved = JSON.parse(fs.readFileSync(path.join(DIR, 'novo', 'profile.json'), 'utf8'));
        expect(saved.categories[0].name).toBe('Só esporte');

        expect((await auth(request(app).put('/curation/api/profiles/..%2Fescape')).send({})).status).toBe(400);
    });

    it('stores PNG and WebP logos and refuses other files', async () => {
        const put = (file: string, type: string, body: Buffer) =>
            auth(request(app).put(`/curation/api/profiles/casa/logos/${file}`)).set('Content-Type', type).send(body);
        const ok = await put('globo.png', 'image/png', PNG);
        expect(ok.status).toBe(200);
        expect(ok.body.url).toMatch(/\/curation\/casa\/logos\/globo\.png$/);
        expect((await put('fake.png', 'image/png', Buffer.from('<svg/>'))).status).toBe(422);
        expect((await put('x.svg', 'image/png', PNG)).status).toBe(400);
        expect((await put('big.png', 'image/png', Buffer.concat([PNG, Buffer.alloc(210 * 1024)]))).status).toBe(413);
        expect((await auth(request(app).delete('/curation/api/profiles/casa/logos/globo.png'))).status).toBe(200);
    });

    it('reads the provider channels of an install and previews a profile on them', async () => {
        const addonUrl = `https://tv.example/${install()}/manifest.json`;
        const source = await auth(request(app).post('/curation/api/source')).send({ addonUrl });
        expect(source.status).toBe(200);
        expect(source.body.groups).toEqual([
            { name: '⚡ GLOBOS / ULTRA', channels: 1 }, { name: '⚡ ABERTOS / ULTRA', channels: 1 },
            { name: '⚡ SPORTV / ULTRA', channels: 1 }, { name: '⚡ ADULTOS / ULTRA', channels: 1 },
        ]);
        expect(source.body.channels).toHaveLength(4);

        const preview = await auth(request(app).post('/curation/api/preview')).send({ addonUrl, profile: PROFILE, name: 'casa' });
        expect(preview.body.genres).toEqual([{ name: 'Esportes', channels: 1 }, { name: 'Abertos', channels: 2 }]);

        const missing = await auth(request(app).post('/curation/api/source')).send({ addonUrl: 'https://tv.example/manifest.json' });
        expect(missing.status).toBe(400);
    });

    it('builds an install link that carries the profile', async () => {
        const res = await auth(request(app).post('/curation/api/install-link')).send({ addonUrl: `https://tv.example/${install()}/manifest.json`, name: 'casa' });
        const t = res.body.url.split('/')[3];
        expect(JSON.parse(Buffer.from(t, 'base64url').toString())).toMatchObject({ provider: 'm3u', curation: 'casa' });
    });

    it('stops answering after ten wrong passwords from one address', async () => {
        const statuses: number[] = [];
        for (let i = 0; i < 12; i++) statuses.push((await auth(request(app).get('/curation/api/session'), `nope-${i}-xxxxxxxx`)).status);
        expect(statuses.slice(-1)[0]).toBe(429);
    });
});

describe('one channel with several qualities', () => {
    const variants = (extra: Record<string, unknown> = {}) => token({ provider: 'm3u', m3uUrl: `${base}/variants.m3u`, ...extra });

    beforeAll(() => {
        writeProfile('merge', {
            mergeVariants: true,
            variantLabels: { UHD: 'Full HD' },
            channels: [{ name: 'Band', sources: [
                { match: 'BAND HDTV UHD', label: 'Full HD (HEVC)' }, { match: 'BAND HDTV', label: 'HD' }, { match: 'BAND HDTV+', label: 'HD backup' },
            ] }],
        });
    });

    it('lists one card per channel with a stable cu id the manifest declares', async () => {
        const t = variants({ curation: 'merge' });
        const manifest = (await get(`/${t}/manifest.json`)).body;
        const metas = (await get(`/${t}/catalog/tv/iptv_channels.json`)).body.metas;
        expect(metas.map((m: any) => m.name)).toEqual(['Band', 'GLOBO SP']);
        for (const m of metas) {
            expect(m.id).toMatch(/^cu[0-9a-f]{8}_/);
            expect(manifest.idPrefixes.some((p: string) => m.id.startsWith(p))).toBe(true);
        }
        expect(metas[0].id.endsWith('_band')).toBe(true);
    });

    it('returns each source as a labelled stream with its own headers', async () => {
        const t = variants({ curation: 'merge' });
        const [band, globo] = (await get(`/${t}/catalog/tv/iptv_channels.json`)).body.metas;
        const streams = (await get(`/${t}/stream/tv/${band.id}.json`)).body.streams;
        expect(streams.map((s: any) => [s.name, s.description, s.url.split('/').pop()])).toEqual([
            ['Band', 'Full HD (HEVC)', 'band4k.m3u8'], ['Band', 'HD', 'band.m3u8'], ['Band', 'HD backup', 'band2.m3u8'],
        ]);
        for (const s of streams) expect(s).not.toHaveProperty('title');
        expect(streams[2].behaviorHints.proxyHeaders.request['User-Agent']).toBe('UA/2');
        expect(streams[0].behaviorHints.proxyHeaders).toBeUndefined();
        const globoStreams = (await get(`/${t}/stream/tv/${globo.id}.json`)).body.streams;
        expect(globoStreams.map((s: any) => s.description)).toEqual(['Full HD', 'HD']);
        expect((await get(`/${t}/meta/tv/${band.id}.json`)).body.meta.name).toBe('Band');
    });

    it('lists the merges in check.json', async () => {
        const check = (await get(`/${variants({ curation: 'merge' })}/check.json`)).body.curation;
        expect(check).toMatchObject({ channels: 2, mergedChannels: 2, mergedSources: 5 });
        expect(check.merges).toEqual(['Band: BAND HDTV UHD, BAND HDTV, BAND HDTV+', 'GLOBO SP: GLOBO SP UHD, GLOBO SP HD']);
    });

    it('keeps the five provider channels on an install without the profile', async () => {
        const metas = (await get(`/${variants()}/catalog/tv/iptv_channels.json`)).body.metas;
        expect(metas).toHaveLength(5);
        expect(metas.every((m: any) => m.id.startsWith('m3'))).toBe(true);
    });
});

describe('profile order and extra guides', () => {
    const guided = (extra: Record<string, unknown> = {}) =>
        token({ provider: 'm3u', m3uUrl: `${base}/guided.m3u`, enableEpg: true, epgUrl: `${base}/own.xml`, ...extra });

    beforeAll(() => {
        writeProfile('guias', {
            guides: [`${base}/extra.xml`, `${base}/broken.xml`],
            categories: [{ name: 'Futebol', groups: [] }, { name: 'TV aberta', groups: [] }],
            otherGroups: 'hide',
            channels: [
                { name: 'Premiere 2', category: 'Futebol', guide: 'premiere.extra', sources: [{ match: 'PREMIERE 2 UHD', label: 'Full HD' }, { match: 'PREMIERE 2 HD', label: 'HD' }] },
                { name: 'Prime Video', category: 'Futebol', sources: [{ match: 'Prime Video' }] },
                { name: 'ESPN', category: 'Futebol', sources: [{ match: 'ESPN' }] },
                { name: 'Globo SP', category: 'TV aberta', sources: [{ match: 'GLOBO SP HD' }] },
                { name: 'Band', category: 'TV aberta', guide: 'band.extra', sources: [{ match: 'BAND HDTV' }] },
                { name: 'SBT', category: 'TV aberta', guide: 'sbt.missing', sources: [{ match: 'SBT HD' }] },
            ],
        });
    });

    it('lists each category in the order the profile writes the channels', async () => {
        const metas = (await get(`/${guided({ curation: 'guias' })}/catalog/tv/iptv_channels.json`)).body.metas;
        expect(metas.map((m: any) => [m.name, m.genres[0]])).toEqual([
            ['Premiere 2', 'Futebol'], ['Prime Video', 'Futebol'], ['ESPN', 'Futebol'],
            ['Globo SP', 'TV aberta'], ['Band', 'TV aberta'], ['SBT', 'TV aberta'],
        ]);
    });

    it('fills the guide of a channel the provider guide lacks from the profile guide, and keeps the provider guide first', async () => {
        const t = guided({ curation: 'guias' });
        const metas = (await get(`/${t}/catalog/tv/iptv_channels.json`)).body.metas;
        const desc = async (name: string) =>
            (await get(`/${t}/meta/tv/${metas.find((m: any) => m.name === name).id}.json`)).body.meta.description;
        expect(await desc('Band')).toContain('NOW: Jornal da Band');
        expect(await desc('Premiere 2')).toContain('NOW: Flamengo x Palmeiras');
        expect(await desc('Globo SP')).toContain('NOW: Jornal Nacional');
        expect(await desc('Prime Video')).not.toContain('NOW:');
    });

    it('reads the profile guides only for a channel whose rule sets guide, and falls back to the provider id', async () => {
        const t = guided({ curation: 'guias' });
        const metas = (await get(`/${t}/catalog/tv/iptv_channels.json`)).body.metas;
        const desc = async (name: string) =>
            (await get(`/${t}/meta/tv/${metas.find((m: any) => m.name === name).id}.json`)).body.meta.description;
        // espn.x exists only in the extra guide, and the ESPN rule has no guide: no borrowed schedule
        expect(await desc('ESPN')).not.toContain('NOW:');
        // sbt.missing is in no guide: the provider id sbt.own still answers
        expect(await desc('SBT')).toContain('NOW: Programa do Ratinho');
    });

    it('reports each extra guide and the channels with a guide in check.json', async () => {
        const check = (await get(`/${guided({ curation: 'guias' })}/check.json`)).body.curation;
        expect(check.channelsWithGuide).toBe(4);
        expect(check.guides).toEqual([
            { host: base.replace('http://', ''), channels: 4 },
            { host: base.replace('http://', ''), channels: 0, error: 'HTTP 500' },
        ]);
    });

    it('downloads a guide once for every install that uses the profile', async () => {
        const before = extraHits;
        expect(before).toBe(1);
        await get(`/${guided({ curation: 'guias', posterShape: 'square' })}/check.json`);
        expect(extraHits).toBe(before);
    });
});
