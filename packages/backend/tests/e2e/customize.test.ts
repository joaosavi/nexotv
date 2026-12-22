/**
 * Customize on a self-hosted instance, end to end: a fake provider with two M3U
 * lists and a guide, a real SQLite file, the Customize API and the addon routes
 * of a cfg_ install, no mocks.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import fs from 'fs';
import path from 'path';
import http from 'http';
import request from 'supertest';
import express from 'express';

const DB = vi.hoisted(() => {
    const nodeFs = require('fs');
    const nodeOs = require('os');
    const nodePath = require('path');
    const dir = nodeFs.mkdtempSync(nodePath.join(nodeOs.tmpdir(), 'nexotv-customize-'));
    process.env.ALLOW_LOCAL_URLS = 'true';
    process.env.CACHE_ENABLED = 'false';
    process.env.IP_RATE_LIMIT_ENABLED = 'false';
    process.env.TOKEN_RATE_LIMIT_ENABLED = 'false';
    process.env.CONFIG_SECRET = 'a test secret of more than sixteen characters';
    process.env.CURATION_DIR = '';
    process.env.CUSTOMIZE_ENABLED = 'true';
    process.env.CUSTOMIZE_DB = nodePath.join(dir, 'customize.db');
    return process.env.CUSTOMIZE_DB as string;
});

import apiRouter from '../../src/routes/api';
import pagesRouter from '../../src/routes/pages';
import stremioRouter from '../../src/routes/stremio';
import { mountCustomize } from '../../src/routes/customize';
import * as store from '../../src/customize/store';
import env from '../../src/config/env';

const PASSWORD = 'correct horse battery';
const H = 3600 * 1000;

let base = '';
let server: http.Server;

function xmltvTime(ms: number) {
    const d = new Date(ms);
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}00 +0000`;
}

function provider(req: http.IncomingMessage, res: http.ServerResponse) {
    const url = new URL(req.url || '/', 'http://fixture');
    if (url.pathname === '/a.m3u') {
        res.writeHead(200, { 'Content-Type': 'audio/x-mpegurl' });
        return res.end([
            '#EXTM3U',
            '#EXTINF:-1 tvg-id="globo.br" tvg-logo="https://example.com/globo.png" group-title="Abertos",Globo SP HD', `${base}/a/globo.m3u8`,
            '#EXTINF:-1 group-title="Esportes",ESPN', `${base}/a/espn.m3u8`,
        ].join('\n'));
    }
    if (url.pathname === '/b.m3u') {
        res.writeHead(200, { 'Content-Type': 'audio/x-mpegurl' });
        return res.end([
            '#EXTM3U',
            '#EXTINF:-1 group-title="TV Aberta" http-user-agent="UA/B",Globo SP FHD', `${base}/b/globo.m3u8`,
            '#EXTINF:-1 group-title="News",News 24', `${base}/b/news.m3u8`,
        ].join('\n'));
    }
    if (url.pathname === '/epg.xml') {
        const now = Date.now();
        res.writeHead(200, { 'Content-Type': 'application/xml' });
        return res.end(`<?xml version="1.0"?><tv><channel id="globo.br"/><programme start="${xmltvTime(now - H)}" stop="${xmltvTime(now + H)}" channel="globo.br"><title>Jornal</title></programme></tv>`);
    }
    if (url.pathname === '/extra.xml') {
        // Eight hourly programmes from now, then one tomorrow: a guide read without the native days keeps the current one and five more
        const hour = Math.floor(Date.now() / H) * H;
        const rows = Array.from({ length: 8 }, (_, i) => `<programme start="${xmltvTime(hour + i * H)}" stop="${xmltvTime(hour + (i + 1) * H)}" channel="espn.extra"><title>Hora ${i}</title></programme>`);
        const noon = Date.parse(`${new Date(hour + 24 * H).toISOString().slice(0, 10)}T12:00:00Z`);
        rows.push(`<programme start="${xmltvTime(noon)}" stop="${xmltvTime(noon + H)}" channel="espn.extra"><title>Final</title></programme>`);
        res.writeHead(200, { 'Content-Type': 'application/xml' });
        return res.end(`<?xml version="1.0"?><tv><channel id="espn.extra"/>${rows.join('')}</tv>`);
    }
    res.writeHead(404);
    res.end();
}

function makeApp() {
    const app = express();
    app.use(express.json({ limit: '512kb' }));
    app.use(apiRouter);
    app.use(pagesRouter);
    mountCustomize(app);
    app.use(stremioRouter);
    app.use('*', (_req, res) => res.status(404).json({ error: 'Not found' }));
    return app;
}

let app: express.Express;

beforeAll(async () => {
    server = http.createServer(provider);
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (address === null || typeof address === 'string') throw new Error('fixture server has no port');
    base = `http://127.0.0.1:${address.port}`;
    app = makeApp();
});

afterAll(async () => {
    await new Promise<void>(resolve => server.close(() => resolve()));
    store.close();
    fs.rmSync(path.dirname(DB), { recursive: true, force: true });
});

const lists = () => [
    { id: 'a', name: 'List A', provider: 'm3u', m3uUrl: `${base}/a.m3u` },
    { id: 'b', name: 'List B', provider: 'm3u', m3uUrl: `${base}/b.m3u` },
];

const PROFILE = {
    categories: [{ name: 'Esportes', groups: ['Esportes'] }],
    hideGroups: ['News'],
    channels: [{
        name: 'Globo', category: 'Abertos', logo: 'https://example.com/globo-curated.png',
        sources: [{ match: 'Globo SP FHD', label: 'Full HD' }, { match: 'Globo SP HD', label: 'HD' }],
    }],
};

async function create(name = 'Home', password = PASSWORD) {
    const res = await request(app).post('/customize/api/configs').send({ name, password });
    expect(res.status).toBe(201);
    return res.body as { id: string; token: string };
}

const authed = (r: request.Test, token: string) => r.set('Authorization', `Bearer ${token}`);

describe('Customize API', () => {
    it('says it is on', async () => {
        expect((await request(app).get('/customize/api/info')).body).toEqual({ enabled: true });
    });

    it('creates a configuration and opens it with its password', async () => {
        const { id, token } = await create();
        expect(id).toMatch(/^[A-Za-z0-9_-]{22}$/);
        const config = await authed(request(app).get('/customize/api/config'), token);
        expect(config.status).toBe(200);
        expect(config.body).toMatchObject({ id, name: 'Home', data: { lists: [], guides: [] } });
        expect(config.body.data.profile).toMatchObject({ categories: [], otherGroups: 'keep' });

        const session = await request(app).post('/customize/api/session').send({ id, password: PASSWORD });
        expect(session.status).toBe(200);
        expect(store.verifySession(session.body.token)).toBe(id);
    });

    it('refuses a short password or an empty name with every error', async () => {
        const res = await request(app).post('/customize/api/configs').send({ name: ' ', password: 'short' });
        expect(res.status).toBe(400);
        expect(res.body.errors).toHaveLength(2);
    });

    it('answers a wrong password with 401 and the tries left, then locks out', async () => {
        const fresh = makeApp();
        const { id } = await create();
        const wrong = await request(fresh).post('/customize/api/session').send({ id, password: 'wrong password!' });
        expect(wrong.status).toBe(401);
        expect(wrong.body).toEqual({ error: 'Wrong password.', triesLeft: 9 });
        // A right password does not use a try
        expect((await request(fresh).post('/customize/api/session').send({ id, password: PASSWORD })).status).toBe(200);
        const statuses: number[] = [];
        for (let i = 0; i < 10; i++) statuses.push((await request(fresh).post('/customize/api/session').send({ id, password: `nope ${i} xxxx` })).status);
        expect(statuses.slice(0, 9)).toEqual(Array(9).fill(401));
        expect(statuses[9]).toBe(429);
        // Locked out even with the right password
        expect((await request(fresh).post('/customize/api/session').send({ id, password: PASSWORD })).status).toBe(429);
    });

    it('rejects a missing, changed, expired or foreign session token', async () => {
        const { id, token } = await create();
        const [, exp, mac] = token.split('.');
        const other = await create('Other');
        const bad = [
            '',
            `${id}.${exp}.${mac.slice(0, -3)}abc`,
            `${other.id}.${exp}.${mac}`,
            `${id}.${Number(exp) - 1}.${mac}`,
            store.signSession(id, Date.now() - 13 * H),
            store.signSession(store.newId()),
        ];
        for (const t of bad) {
            const res = await authed(request(app).get('/customize/api/config'), t);
            expect(res.status, t).toBe(401);
            expect(res.body).not.toHaveProperty('data');
        }
        expect((await request(app).get('/customize/api/config')).status).toBe(401);
        expect((await request(app).get('/customize/api/config').set('Authorization', `Basic ${token}`)).status).toBe(401);
    });

    it('validates a save and returns every error', async () => {
        const { token } = await create();
        const res = await authed(request(app).put('/customize/api/config'), token).send({
            name: 'Home',
            data: {
                lists: [
                    { id: 'a', name: 'A', provider: 'ftp' },
                    { id: 'B!', name: 'B', provider: 'm3u', m3uUrl: 'file:///etc/passwd' },
                ],
                guides: [{ id: 'g', name: 'G', url: 'not a url' }],
                profile: {
                    channels: [{ name: 'Band', logo: 'band.png', sources: [{ match: 'BAND' }] }],
                    groupLogos: [{ group: 'EVENTOS', logo: 'events.png' }],
                },
            },
        });
        expect(res.status).toBe(400);
        expect(res.body.errors).toEqual([
            'lists[0].provider must be one of xtream, m3u, iptv-org.',
            'lists[1].id must be 1 to 12 lowercase letters or digits.',
            'lists[1].m3uUrl must be an http(s) URL.',
            'guides[0].url must be an http(s) URL.',
            'profile: channels[0].logo must be an http(s) URL.',
            'profile: groupLogos[0].logo must be an http(s) URL.',
        ]);
    });

    it('lets the install link read the addon and nothing else', async () => {
        const { id, token } = await create();
        const data = { lists: lists(), profile: PROFILE };
        expect((await authed(request(app).put('/customize/api/config'), token).send({ name: 'Home', data })).status).toBe(200);
        // What the link carries (the id, or the cfg_ token) never opens the API, for reading or writing
        const writes: Array<[string, string, object]> = [
            ['put', '/customize/api/config', { name: 'Taken', data: { lists: [] } }],
            ['put', '/customize/api/password', { current: 'x', next: 'a brand new password' }],
            ['post', '/customize/api/import/preview', { file: {}, mode: 'replace' }],
            ['get', '/customize/api/config', {}],
            ['get', '/customize/api/export', {}],
        ];
        for (const bearer of [id, `cfg_${id}`]) {
            for (const [method, path, body] of writes) {
                const res = await (request(app) as any)[method](path).set('Authorization', `Bearer ${bearer}`).send(body);
                expect(res.status, `${method} ${path} with ${bearer.slice(0, 4)}`).toBe(401);
            }
        }
        // The addon routes under the link only read, and the configuration is unchanged
        expect((await request(app).put(`/cfg_${id}/manifest.json`).send({})).status).not.toBe(200);
        expect((await authed(request(app).get('/customize/api/config'), token)).body.name).toBe('Home');
    });

    it('changes the password only with the current one', async () => {
        const { id, token } = await create();
        const wrong = await authed(request(makeApp()).put('/customize/api/password'), token).send({ current: 'not the password', next: 'a brand new password' });
        expect(wrong.status).toBe(401);
        expect(wrong.body.triesLeft).toBe(9);
        const short = await authed(request(app).put('/customize/api/password'), token).send({ current: PASSWORD, next: 'short' });
        expect(short.status).toBe(400);
        const ok = await authed(request(app).put('/customize/api/password'), token).send({ current: PASSWORD, next: 'a brand new password' });
        expect(ok.status).toBe(200);
        expect((await request(app).post('/customize/api/session').send({ id, password: 'a brand new password' })).status).toBe(200);
        // A token from before the change no longer opens the configuration; the one the change returned does
        expect((await authed(request(app).get('/customize/api/config'), token)).status).toBe(401);
        expect((await authed(request(app).get('/customize/api/config'), ok.body.token)).status).toBe(200);
    });

    it('exports the profile and guides without any list or credential', async () => {
        const { token } = await create();
        const data = {
            lists: [{ id: 'x', name: 'Panel', provider: 'xtream', xtreamUrl: 'http://panel.example', xtreamUsername: 'joe', xtreamPassword: 'PanelSecretPw1' }],
            guides: [
                { id: 'g', name: 'Guide', url: `${base}/epg.xml` },
                { id: 't', name: 'Token guide', url: 'http://guideuser:GuidePass9@guides.example/guide.xml?token=GUIDESECRET' },
                { id: 'x', name: 'Panel guide', url: 'http://iptv.example/xmltv.php?username=joe&password=PanelSecretPw1' },
            ],
            profile: { ...PROFILE, guides: ['http://guides.example/epg.xml?key=PROFILESECRET'] },
        };
        expect((await authed(request(app).put('/customize/api/config'), token).send({ name: 'Home', data })).status).toBe(200);
        const res = await authed(request(app).get('/customize/api/export'), token);
        expect(res.body.guides.map((g: any) => g.url)).toEqual([`${base}/epg.xml`, 'http://guides.example/guide.xml', 'http://iptv.example/xmltv.php']);
        expect(res.body.profile.guides).toEqual(['http://guides.example/epg.xml']);
        for (const secret of ['GUIDESECRET', 'GuidePass9', 'guideuser', 'PROFILESECRET']) expect(res.text).not.toContain(secret);
        expect(res.status).toBe(200);
        expect(res.headers['content-disposition']).toMatch(/^attachment/);
        expect(Object.keys(res.body).sort()).toEqual(['guides', 'nexotv', 'profile', 'version']);
        expect(res.body).toMatchObject({ nexotv: 'customize', version: 1 });
        expect(res.text).not.toContain('PanelSecretPw1');
        expect(res.text).not.toContain('panel.example');
        expect(res.text).not.toContain('joe');
    });

    it('previews the import of a bare 3.2.0 profile, dropping logo files', async () => {
        const { token } = await create();
        const file = {
            categories: [{ name: 'Free TV', groups: ['⚡ ABERTOS / ULTRA'] }],
            hideGroups: ['⚡ ADULTOS / ULTRA'],
            channels: [
                { name: 'Band', logo: 'band.png', sources: [{ match: 'BAND HDTV' }] },
                { name: 'Globo', logo: 'https://example.com/g.png', sources: [{ match: 'GLOBO SP HD' }, { match: 'GLOBO SP UHD' }] },
            ],
            groupLogos: [{ group: 'EVENTOS', logo: 'events.png' }, { group: 'NFL', logo: 'https://example.com/nfl.png' }],
        };
        const res = await authed(request(app).post('/customize/api/import/preview'), token).send({ file, mode: 'replace' });
        expect(res.status).toBe(200);
        expect(res.body).toMatchObject({
            catalogs: 1, channels: 2, logoUrls: 1,
            skipped: [],
            warnings: [
                { name: 'Band', reason: 'Imported without its logo: band.png is a file, and Customize takes logo URLs.' },
                { name: 'EVENTOS', reason: 'Group logo not imported: events.png is a file, and Customize takes logo URLs.' },
            ],
            removed: { catalogs: 0, channelEdits: 0, guides: 0 },
            added: { catalogs: 1, merged: 0, channels: 2, guides: 0 },
        });
        expect(res.body.data.profile.channels[0]).toEqual({ name: 'Band', sources: [{ match: 'BAND HDTV' }] });
        expect(res.body.data.profile.hideGroups).toEqual(['⚡ ADULTOS / ULTRA']);
        expect(res.body.data.profile.groupLogos).toEqual([{ group: 'NFL', logo: 'https://example.com/nfl.png' }]);
        // Nothing was saved
        expect((await authed(request(app).get('/customize/api/config'), token)).body.data.profile.channels).toEqual([]);

        const exported = { nexotv: 'customize', version: 1, profile: { channels: [{ name: 'Band', sources: [{ match: 'BAND HDTV' }] }] }, guides: [] };
        const added = await authed(request(app).post('/customize/api/import/preview'), token).send({ file: exported, mode: 'add' });
        expect(added.body.added).toEqual({ catalogs: 0, merged: 0, channels: 1, guides: 0 });
        expect((await authed(request(app).post('/customize/api/import/preview'), token).send({ file, mode: 'merge' })).status).toBe(400);

        // Group logos: saved only when given, and Add joins them by group. Same token: create() is rate limited per file
        const plain = { lists: lists(), profile: { channels: [{ name: 'Band', sources: [{ match: 'BAND' }] }] } };
        expect((await authed(request(app).put('/customize/api/config'), token).send({ name: 'Home', data: plain })).status).toBe(200);
        expect((await authed(request(app).get('/customize/api/config'), token)).body.data.profile).not.toHaveProperty('groupLogos');
        expect((await authed(request(app).get('/customize/api/export'), token)).body.profile).not.toHaveProperty('groupLogos');

        const withLogos = { lists: lists(), profile: { ...plain.profile, groupLogos: [{ group: 'EVENTOS', logo: 'https://example.com/ev.png' }] } };
        expect((await authed(request(app).put('/customize/api/config'), token).send({ name: 'Home', data: withLogos })).status).toBe(200);
        const groupFile = {
            channels: [{ name: 'Band', sources: [{ match: 'BAND HDTV' }] }],
            groupLogos: [
                { group: 'Band', logo: 'band.png' },
                { group: 'eventos', logo: 'https://example.com/other.png' },
                { group: 'NFL', logo: 'https://example.com/nfl.png' },
            ],
        };
        const joined = await authed(request(app).post('/customize/api/import/preview'), token).send({ file: groupFile, mode: 'add' });
        expect(joined.status).toBe(200);
        expect(joined.body.data.profile.groupLogos).toEqual([
            { group: 'EVENTOS', logo: 'https://example.com/ev.png' },
            { group: 'NFL', logo: 'https://example.com/nfl.png' },
        ]);
        expect(joined.body.skipped).toEqual([
            { name: 'Band', reason: 'A channel with this name is already in your configuration' },
            { name: 'eventos', reason: 'A logo for this group is already in your configuration' },
        ]);
        // The skipped channel Band takes its own warnings away, not the group's
        expect(joined.body.warnings).toEqual([{ name: 'Band', reason: 'Group logo not imported: band.png is a file, and Customize takes logo URLs.' }]);
    });

    it('checks one list, lists the channels of a draft and previews it', async () => {
        const { token } = await create();
        const check = await authed(request(app).post('/customize/api/lists/check'), token).send({ list: lists()[0] });
        expect(check.body).toEqual({ status: 'ok', channels: 2, groups: 2, withGuide: 0 });
        const broken = await authed(request(app).post('/customize/api/lists/check'), token).send({ list: { id: 'z', name: 'Z', provider: 'm3u', m3uUrl: `${base}/missing.m3u` } });
        expect(broken.body.status).toBe('error');
        expect(broken.body.message).toMatch(/404/);

        const channels = await authed(request(app).post('/customize/api/channels'), token).send({ data: { lists: lists() } });
        expect(channels.body.lists.map((l: any) => [l.id, l.groups.map((g: any) => [g.name, g.channels.map((c: any) => c.name)])])).toEqual([
            ['a', [['Abertos', ['Globo SP HD']], ['Esportes', ['ESPN']]]],
            ['b', [['TV Aberta', ['Globo SP FHD']], ['News', ['News 24']]]],
        ]);
        expect(channels.body.lists[0].groups[0].channels[0]).toMatchObject({ logo: 'https://example.com/globo.png' });

        const preview = await authed(request(app).post('/customize/api/preview'), token).send({ data: { lists: lists(), guides: [{ id: 'g', name: 'G', url: `${base}/epg.xml` }], profile: PROFILE } });
        expect(preview.status).toBe(200);
        expect(preview.body.catalogs.map((c: any) => [c.name, c.channels.map((x: any) => x.name)])).toEqual([['Esportes', ['ESPN']], ['Abertos', ['Globo']]]);
        const globo = preview.body.catalogs[1].channels[0];
        expect(globo).toMatchObject({ logo: 'https://example.com/globo-curated.png', guide: 'globo.br' });
        expect(globo.streams).toEqual([
            { label: 'Full HD', channel: 'Globo SP FHD', list: 'b' },
            { label: 'HD', channel: 'Globo SP HD', list: 'a' },
        ]);
        expect(preview.body.other).toEqual({ count: 0, shown: true });
        expect(preview.body.hidden).toEqual([{ id: expect.any(String), name: 'News 24', list: 'b' }]);
        expect(preview.body.unmatched).toEqual([]);
    });

    it('brings an exported guide back with its login, and says so when it cannot', async () => {
        const { token } = await create();
        const secretUrl = 'http://guideuser:GuidePass9@guides.example/guide.xml?token=GUIDESECRET';
        const saved = { lists: lists(), guides: [{ id: 'g', name: 'Token guide', url: secretUrl }], profile: { channels: [] } };
        expect((await authed(request(app).put('/customize/api/config'), token).send({ name: 'Home', data: saved })).status).toBe(200);
        const file = (await authed(request(app).get('/customize/api/export'), token)).body;
        expect(file.guides[0].url).toBe('http://guides.example/guide.xml');

        // Same address as a guide of this configuration: its login stays, in both modes, with no second copy
        for (const mode of ['replace', 'add']) {
            const res = await authed(request(app).post('/customize/api/import/preview'), token).send({ file, mode });
            expect(res.status, mode).toBe(200);
            expect(res.body.data.guides, mode).toEqual([{ id: 'g', name: 'Token guide', url: secretUrl }]);
            expect(res.body.warnings, mode).toEqual([]);
        }

        // A configuration without that guide gets the address without the login, listed to fix
        const other = await create();
        const res = await authed(request(app).post('/customize/api/import/preview'), other.token).send({ file, mode: 'replace' });
        expect(res.body.data.guides).toEqual([{ id: 'g', name: 'Token guide', url: 'http://guides.example/guide.xml' }]);
        expect(res.body.warnings).toEqual([{ name: 'Token guide', reason: 'The export left out its login. Add it in Lists, Guides.' }]);
    });

    it('gives each exported guide back its own login, matched by id and address', async () => {
        const { token } = await create();
        const ana = 'http://iptv.example/xmltv.php?username=ana&password=pwana';
        const bia = 'http://iptv.example/xmltv.php?username=bia&password=pwbia';
        const saved = { lists: lists(), guides: [{ id: 'xa', name: 'Xtream ana', url: ana }, { id: 'xb', name: 'Xtream bia', url: bia }], profile: { channels: [] } };
        expect((await authed(request(app).put('/customize/api/config'), token).send({ name: 'Home', data: saved })).status).toBe(200);
        const file = (await authed(request(app).get('/customize/api/export'), token)).body;
        const res = await authed(request(app).post('/customize/api/import/preview'), token).send({ file, mode: 'replace' });
        expect(res.body.data.guides).toEqual(saved.guides);
        expect(res.body.warnings).toEqual([]);
        expect(res.body.guides).toBe(2);
        expect(res.body.removed.guides).toBe(2);
        expect(res.body.lists).toBe(2);

        // Same address, other ids: no login is guessed, both are listed to fix
        const swapped = { lists: lists(), guides: [{ id: 'g1', name: 'One', url: ana }, { id: 'g2', name: 'Two', url: bia }], profile: { channels: [] } };
        expect((await authed(request(app).put('/customize/api/config'), token).send({ name: 'Home', data: swapped })).status).toBe(200);
        const guessed = await authed(request(app).post('/customize/api/import/preview'), token).send({ file, mode: 'replace' });
        expect(guessed.body.data.guides.map((g: any) => g.url)).toEqual(['http://iptv.example/xmltv.php', 'http://iptv.example/xmltv.php']);
        expect(guessed.body.warnings.map((w: any) => w.name)).toEqual(['Xtream ana', 'Xtream bia']);
    });

    it('keeps the login an imported guide brings, and lists a guide Add leaves out', async () => {
        const { token } = await create();
        const mine = 'http://guideuser:Mine9@guides.example/guide.xml?token=MINE';
        const saved = { lists: lists(), guides: [{ id: 'g', name: 'Mine', url: mine }], profile: { channels: [] } };
        expect((await authed(request(app).put('/customize/api/config'), token).send({ name: 'Home', data: saved })).status).toBe(200);
        const theirs = 'http://other:Theirs9@guides.example/guide.xml?token=THEIRS';
        const file = { nexotv: 'customize', version: 1, profile: { channels: [] }, guides: [{ id: 'g', name: 'Theirs', url: theirs }] };
        const replaced = await authed(request(app).post('/customize/api/import/preview'), token).send({ file, mode: 'replace' });
        expect(replaced.body.data.guides).toEqual([{ id: 'g', name: 'Theirs', url: theirs }]);
        const added = await authed(request(app).post('/customize/api/import/preview'), token).send({ file, mode: 'add' });
        expect(added.body.data.guides).toEqual(saved.guides);
        expect(added.body.skipped).toEqual([{ name: 'Theirs', reason: 'A guide at this address is already in your configuration' }]);
        expect(added.body.added.guides).toBe(0);
    });

    it('keeps the To check line of a guide Add imports when another guide has the same name', async () => {
        const { token } = await create();
        const both = { lists: lists(), guides: [{ id: 'n1', name: 'EPG', url: 'http://new.example/epg.xml?token=NEWTOK' }, { id: 'x1', name: 'EPG', url: 'http://iptv.example/xmltv.php?username=ana&password=pwana' }], profile: { channels: [] } };
        expect((await authed(request(app).put('/customize/api/config'), token).send({ name: 'Home', data: both })).status).toBe(200);
        const file = (await authed(request(app).get('/customize/api/export'), token)).body;
        const bia = { lists: lists(), guides: [{ id: 'b1', name: 'Bia', url: 'http://iptv.example/xmltv.php?username=bia&password=pwbia' }], profile: { channels: [] } };
        expect((await authed(request(app).put('/customize/api/config'), token).send({ name: 'Home', data: bia })).status).toBe(200);
        const res = await authed(request(app).post('/customize/api/import/preview'), token).send({ file, mode: 'add' });
        expect(res.body.data.guides.map((g: any) => g.url)).toEqual([bia.guides[0].url, 'http://new.example/epg.xml']);
        expect(res.body.skipped).toEqual([{ name: 'EPG', reason: 'A guide at this address is already in your configuration' }]);
        expect(res.body.warnings).toEqual([{ name: 'EPG', reason: 'The export left out its login. Add it in Lists, Guides.' }]);
    });

    it('counts the catalogs an added import merges by name', async () => {
        const { token } = await create();
        const saved = { lists: lists(), profile: { categories: [{ name: 'News', groups: ['News'] }], channels: [{ name: 'Globo', sources: [{ match: 'Globo SP HD' }] }] } };
        expect((await authed(request(app).put('/customize/api/config'), token).send({ name: 'Home', data: saved })).status).toBe(200);
        const file = { nexotv: 'customize', version: 1, profile: { categories: [{ name: 'news', groups: [] }, { name: 'Sports', groups: ['Esportes'] }], channels: [{ name: 'Globo', sources: [{ match: 'Globo SP FHD' }] }] }, guides: [] };
        const res = await authed(request(app).post('/customize/api/import/preview'), token).send({ file, mode: 'add' });
        expect(res.status).toBe(200);
        expect(res.body.added).toEqual({ catalogs: 1, merged: 1, channels: 0, guides: 0 });
        expect(res.body.warnings).toEqual([]);
        expect(res.body.skipped).toEqual([{ name: 'Globo', reason: 'A channel with this name is already in your configuration' }]);
    });

    it('checks an extra guide against the saved channels', async () => {
        const { token } = await create();
        await authed(request(app).put('/customize/api/config'), token).send({ name: 'Home', data: { lists: lists() } });
        const res = await authed(request(app).post('/customize/api/guides/check'), token).send({ url: `${base}/epg.xml` });
        expect(res.body).toEqual({ status: 'ok', channels: 1, listChannels: 4, matched: 1, withoutGuide: 3, matches: [{ channel: 'Globo SP HD', guideId: 'globo.br' }], ids: ['globo.br'] });
        // A rule that points News 24 at globo.br takes it out of the channels without a guide
        const withRule = { lists: lists(), profile: { channels: [{ name: 'News', guide: 'globo.br', sources: [{ match: 'News 24', list: 'b' }] }] } };
        expect((await authed(request(app).put('/customize/api/config'), token).send({ name: 'Home', data: withRule })).status).toBe(200);
        const ruled = await authed(request(app).post('/customize/api/guides/check'), token).send({ url: `${base}/epg.xml` });
        expect(ruled.body).toMatchObject({ channels: 1, matched: 2, withoutGuide: 2 });
        expect(ruled.body.matches).toContainEqual({ channel: 'News 24', guideId: 'globo.br' });
        const missing = await authed(request(app).post('/customize/api/guides/check'), token).send({ url: `${base}/nope.xml` });
        expect(missing.body.status).toBe('error');
    });
});

describe('cfg_ install', () => {
    let id = '';
    let token = '';
    const get = (p: string) => request(app).get(p).set('Host', 'tv.example');

    beforeAll(async () => {
        ({ id, token } = await create('Living room'));
        const res = await authed(request(app).put('/customize/api/config'), token).send({ name: 'Living room', data: { lists: lists(), guides: [], profile: PROFILE } });
        expect(res.status).toBe(200);
    });

    it('names the addon after the configuration and declares every list prefix', async () => {
        const manifest = (await get(`/cfg_${id}/manifest.json`)).body;
        expect(manifest.name).toBe('Living room');
        expect(manifest.catalogs[0].name).toBe('Living room');
        expect(manifest.catalogs[0].genres).toEqual(['All Channels', 'Esportes', 'Abertos']);
        expect(manifest.behaviorHints.configureUrl).toBe('http://tv.example/customize');
        expect(manifest.idPrefixes).toHaveLength(3);
        expect(manifest.idPrefixes[0]).toMatch(/^m3[0-9a-f]{8}_$/);
        expect(manifest.idPrefixes[2]).toMatch(/^cu[0-9a-f]{8}_$/);
    });

    it('merges one channel of each list into one, with both streams in profile order', async () => {
        const metas = (await get(`/cfg_${id}/catalog/tv/iptv_channels.json`)).body.metas;
        expect(metas.map((m: any) => [m.name, m.genres[0]])).toEqual([['ESPN', 'Esportes'], ['Globo', 'Abertos']]);
        const manifest = (await get(`/cfg_${id}/manifest.json`)).body;
        for (const m of metas) expect(manifest.idPrefixes.some((p: string) => m.id.startsWith(p))).toBe(true);

        const globo = metas[1];
        expect(globo.logo).toBe('https://example.com/globo-curated.png');
        const streams = (await get(`/cfg_${id}/stream/tv/${globo.id}.json`)).body.streams;
        expect(streams.map((s: any) => [s.name, s.description, s.url])).toEqual([
            ['Globo', 'Full HD', `${base}/b/globo.m3u8`],
            ['Globo', 'HD', `${base}/a/globo.m3u8`],
        ]);
        expect(streams[0].behaviorHints.proxyHeaders.request['User-Agent']).toBe('UA/B');
        expect((await get(`/cfg_${id}/meta/tv/${globo.id}.json`)).body.meta.name).toBe('Globo');
    });

    it('keeps the ids of the list, so they match its Lite install', async () => {
        const lite = Buffer.from(JSON.stringify({ provider: 'm3u', m3uUrl: `${base}/a.m3u` })).toString('base64url');
        const liteIds = (await get(`/${lite}/catalog/tv/iptv_channels.json`)).body.metas.map((m: any) => m.id);
        const espn = (await get(`/cfg_${id}/catalog/tv/iptv_channels.json`)).body.metas[0];
        expect(liteIds).toContain(espn.id);
        const streams = (await get(`/cfg_${id}/stream/tv/${espn.id}.json`)).body.streams;
        expect(streams.map((s: any) => s.url)).toEqual([`${base}/a/espn.m3u8`]);
    });

    it('picks up a saved profile without rebuilding the lists', async () => {
        const next = { ...PROFILE, categories: [{ name: 'Sports', groups: ['Esportes'] }] };
        expect((await authed(request(app).put('/customize/api/config'), token).send({ name: 'Living room', data: { lists: lists(), profile: next } })).status).toBe(200);
        expect((await get(`/cfg_${id}/manifest.json`)).body.catalogs[0].genres).toEqual(['All Channels', 'Sports', 'Abertos']);
    });

    it('answers 404 for an unknown configuration', async () => {
        expect((await get(`/cfg_${store.newId()}/manifest.json`)).status).toBe(404);
    });
});

describe('cfg_ install with the native guide grid', () => {
    const get = (p: string) => request(app).get(p).set('Host', 'tv.example');
    const withGuide = () => [{ ...lists()[0], epgUrl: `${base}/epg.xml`, enableEpg: true }, lists()[1]];

    let id = '';
    let token = '';
    beforeAll(async () => {
        ({ id, token } = await create('Grid'));
    });

    async function install(data: object) {
        expect((await authed(request(app).put('/customize/api/config'), token).send({ name: 'Grid', data })).status).toBe(200);
        return id;
    }

    it('declares the guide and returns the day schedule when a list has its guide on', async () => {
        env.EPG_NATIVE_ENABLED = true;
        try {
            const id = await install({ lists: withGuide(), profile: PROFILE });
            const manifest = (await get(`/cfg_${id}/manifest.json`)).body;
            expect(manifest.behaviorHints.epgProvider).toBe(true);
            expect(manifest.catalogs[0].extra.map((e: any) => e.name)).toContain('date');

            const today = new Date().toISOString().slice(0, 10);
            const page = (await get(`/cfg_${id}/catalog/tv/iptv_channels/date=${today}.json`)).body.metasDetailed;
            const globo = page.find((m: any) => m.name === 'Globo');
            expect(globo.behaviorHints.hasScheduledVideos).toBe(true);
            expect(globo.videos.map((v: any) => v.title)).toContain('Jornal');
        } finally {
            env.EPG_NATIVE_ENABLED = false;
        }
    });

    it('shows the whole day of an extra guide for a channel whose rule picks it', async () => {
        env.EPG_NATIVE_ENABLED = true;
        try {
            const profile = { ...PROFILE, channels: [...PROFILE.channels, { name: 'ESPN', category: 'Esportes', guide: 'espn.extra', sources: [{ match: 'ESPN' }] }] };
            const id = await install({ lists: withGuide(), guides: [{ id: 'x', name: 'Extra', url: `${base}/extra.xml` }], profile });
            const tomorrow = new Date(Date.now() + 24 * H).toISOString().slice(0, 10);
            const page = (await get(`/cfg_${id}/catalog/tv/iptv_channels/date=${tomorrow}.json`)).body.metasDetailed;
            const espn = page.find((m: any) => m.name === 'ESPN');
            expect(espn.videos.map((v: any) => v.title)).toContain('Final');
        } finally {
            env.EPG_NATIVE_ENABLED = false;
        }
    });

    it('leaves the grid off when no list has its guide on, or the instance has it off', async () => {
        env.EPG_NATIVE_ENABLED = true;
        try {
            const id = await install({ lists: lists(), profile: PROFILE });
            const manifest = (await get(`/cfg_${id}/manifest.json`)).body;
            expect(manifest.behaviorHints).not.toHaveProperty('epgProvider');
            expect(manifest.catalogs[0].extra.map((e: any) => e.name)).not.toContain('date');
        } finally {
            env.EPG_NATIVE_ENABLED = false;
        }
        const id = await install({ lists: withGuide(), profile: PROFILE });
        const manifest = (await get(`/cfg_${id}/manifest.json`)).body;
        expect(manifest.behaviorHints).not.toHaveProperty('epgProvider');
        expect(manifest.catalogs[0].extra.map((e: any) => e.name)).not.toContain('date');
    });
});

describe('Customize page', () => {
    it('is served at /customize, or says it is not built', async () => {
        const res = await request(app).get('/customize');
        expect([200, 503]).toContain(res.status);
        // Unknown API paths sit behind the session check
        expect((await request(app).get('/customize/api/nothing')).status).toBe(401);
    });
});
