/**
 * A Customize configuration whose profile passes the default limits (2,000 entries, 512 KB request),
 * saved through the server's own body parser on an instance with CURATION_MAX_ENTRIES raised. No mocks.
 */
import { describe, it, expect, vi, afterAll } from 'vitest';
import fs from 'fs';
import path from 'path';
import request from 'supertest';
import express from 'express';

const DB = vi.hoisted(() => {
    const nodeFs = require('fs');
    const nodeOs = require('os');
    const nodePath = require('path');
    const dir = nodeFs.mkdtempSync(nodePath.join(nodeOs.tmpdir(), 'nexotv-large-profile-'));
    process.env.IP_RATE_LIMIT_ENABLED = 'false';
    process.env.TOKEN_RATE_LIMIT_ENABLED = 'false';
    process.env.CONFIG_SECRET = 'a test secret of more than sixteen characters';
    process.env.CURATION_DIR = '';
    process.env.CUSTOMIZE_ENABLED = 'true';
    process.env.CUSTOMIZE_DB = nodePath.join(dir, 'customize.db');
    process.env.CURATION_MAX_ENTRIES = '6000';
    return process.env.CUSTOMIZE_DB as string;
});

import { jsonBody } from '../../src/middleware/jsonBody';
import { mountCustomize } from '../../src/routes/customize';
import * as store from '../../src/customize/store';

afterAll(() => {
    store.close();
    fs.rmSync(path.dirname(DB), { recursive: true, force: true });
});

function makeApp() {
    const app = express();
    app.use(jsonBody());
    mountCustomize(app);
    return app;
}

// 3,000 channel rules of one source each: 6,000 entries' worth of room is needed, and the request is over 512 KB
const bigProfile = () => ({
    channels: Array.from({ length: 3000 }, (_, i) => ({
        name: `Channel ${i}`,
        sources: [{ match: `Provider channel number ${i} with a long name as panels write them ${'x'.repeat(100)}`, list: 'a' }],
    })),
});

describe('profile over the default limits', () => {
    it('saves through the server body parser when CURATION_MAX_ENTRIES is raised', async () => {
        const app = makeApp();
        const created = await request(app).post('/customize/api/configs').send({ name: 'Casa', password: 'correct horse battery' });
        expect(created.status).toBe(201);
        const data = { lists: [{ id: 'a', name: 'List A', provider: 'm3u', m3uUrl: 'http://panel.example/a.m3u' }], profile: bigProfile() };
        const body = JSON.stringify({ name: 'Casa', data });
        expect(Buffer.byteLength(body)).toBeGreaterThan(512 * 1024);

        const res = await request(app).put('/customize/api/config')
            .set('Authorization', `Bearer ${created.body.token}`).set('Content-Type', 'application/json').send(body);
        expect(res.status).toBe(200);
        const saved = await request(app).get('/customize/api/config').set('Authorization', `Bearer ${created.body.token}`);
        expect(saved.body.data.profile.channels).toHaveLength(3000);
    });
});
