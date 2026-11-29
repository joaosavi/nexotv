/**
 * Guard for the public instance: with CUSTOMIZE_ENABLED unset, nothing of
 * Customize exists. A cfg_ token fails to parse like any bad token, /customize
 * falls through to the token router, and no database file is created.
 */
import { describe, it, expect, vi, afterAll } from 'vitest';
import fs from 'fs';
import path from 'path';
import express from 'express';
import request from 'supertest';

const DB = vi.hoisted(() => {
    const nodeFs = require('fs');
    const nodeOs = require('os');
    const nodePath = require('path');
    const dir = nodeFs.mkdtempSync(nodePath.join(nodeOs.tmpdir(), 'nexotv-customize-off-'));
    process.env.CACHE_ENABLED = 'false';
    process.env.IP_RATE_LIMIT_ENABLED = 'false';
    process.env.TOKEN_RATE_LIMIT_ENABLED = 'false';
    process.env.CONFIG_SECRET = 'a test secret of more than sixteen characters';
    process.env.CURATION_DIR = '';
    delete process.env.CUSTOMIZE_ENABLED;
    process.env.CUSTOMIZE_DB = nodePath.join(dir, 'customize.db');
    return process.env.CUSTOMIZE_DB as string;
});

import apiRouter from '../../src/routes/api';
import pagesRouter from '../../src/routes/pages';
import stremioRouter from '../../src/routes/stremio';

async function makeApp() {
    const app = express();
    app.use(express.json({ limit: '512kb' }));
    app.use(apiRouter);
    app.use(pagesRouter);
    // The Customize router does not exist before the feature, so it is optional here
    const customize = await import('../../src/routes/customize').catch(() => null);
    if (customize) customize.mountCustomize(app);
    app.use(stremioRouter);
    app.use('*', (_req, res) => res.status(404).json({ error: 'Not found' }));
    return app;
}

afterAll(() => fs.rmSync(path.dirname(DB), { recursive: true, force: true }));

const INVALID = { error: 'Invalid configuration token' };

describe('without CUSTOMIZE_ENABLED', () => {
    it('treats a cfg_ token like any token that does not parse', async () => {
        const app = await makeApp();
        for (const p of ['/cfg_AAAAAAAAAAAAAAAAAAAAAA/manifest.json', '/cfg_AAAAAAAAAAAAAAAAAAAAAA/catalog/tv/iptv_channels.json']) {
            const res = await request(app).get(p);
            expect(res.status, p).toBe(400);
            expect(res.body).toEqual(INVALID);
        }
    });

    it('tells the configure page that Customize is off, with a 200', async () => {
        const app = await makeApp();
        const res = await request(app).get('/api/customize');
        expect(res.status).toBe(200);
        expect(res.body).toEqual({ enabled: false });
    });

    it('has no /customize routes and opens no database', async () => {
        const app = await makeApp();
        for (const p of ['/customize/api/info', '/customize/api/config', '/customize/assets/index.js']) {
            const res = await request(app).get(p);
            expect(res.status, p).toBe(400);
            expect(res.body).toEqual(INVALID);
        }
        expect((await request(app).post('/customize/api/configs').send({ name: 'x', password: 'a long password' })).body).toEqual(INVALID);
        expect(fs.existsSync(DB)).toBe(false);
    });
});
