import { describe, it, expect, vi, afterAll } from 'vitest';
import fs from 'fs';
import path from 'path';

const DB = vi.hoisted(() => {
    const nodeFs = require('fs');
    const nodeOs = require('os');
    const nodePath = require('path');
    const dir = nodeFs.mkdtempSync(nodePath.join(nodeOs.tmpdir(), 'nexotv-customize-store-'));
    process.env.CONFIG_SECRET = 'a test secret of more than sixteen characters';
    process.env.CUSTOMIZE_ENABLED = 'true';
    process.env.CUSTOMIZE_DB = nodePath.join(dir, 'customize.db');
    return process.env.CUSTOMIZE_DB as string;
});

import * as store from '../../src/customize/store';
import { emptyData, parseConfigData } from '../../src/customize/schema';

afterAll(() => {
    store.close();
    fs.rmSync(path.dirname(DB), { recursive: true, force: true });
});

describe('customize store', () => {
    it('makes 22-character base64url ids that differ every time', async () => {
        const a = await store.createConfig('Casa', 'a long password');
        const b = await store.createConfig('Casa', 'a long password');
        expect(a.id).toMatch(/^[A-Za-z0-9_-]{22}$/);
        expect(b.id).not.toBe(a.id);
        expect(store.getConfig(a.id)).toMatchObject({ id: a.id, name: 'Casa', data: emptyData() });
    });

    it('accepts only the right password, and none for an unknown id', async () => {
        const { id } = await store.createConfig('Casa', 'a long password');
        expect(await store.checkPassword(id, 'a long password')).toBe(true);
        expect(await store.checkPassword(id, 'a long passwore')).toBe(false);
        expect(await store.checkPassword(id, '')).toBe(false);
        expect(await store.checkPassword(store.newId(), 'a long password')).toBe(false);
        expect(await store.checkPassword('../../etc/passwd', 'a long password')).toBe(false);
        await store.setPassword(id, 'another long one');
        expect(await store.checkPassword(id, 'a long password')).toBe(false);
        expect(await store.checkPassword(id, 'another long one')).toBe(true);
    });

    it('keeps the data encrypted at rest: the file has no list password or URL', async () => {
        const { id } = await store.createConfig('Sala de estar', 'a long password');
        const parsed = parseConfigData({
            lists: [{ id: 'a', name: 'Panel', provider: 'xtream', xtreamUrl: 'http://panel.example', xtreamUsername: 'joe', xtreamPassword: 'Sup3rS3cretPanelPw' }],
        });
        if ('errors' in parsed) throw new Error(parsed.errors.join(' '));
        const updatedAt = store.updateConfig(id, 'Sala de estar', parsed.value);
        expect(updatedAt).toBeGreaterThan(0);
        expect(store.getConfig(id)!.data.lists[0].xtreamPassword).toBe('Sup3rS3cretPanelPw');

        const raw = fs.readFileSync(DB);
        // The name is stored in clear, so this is the right file
        expect(raw.includes(Buffer.from('Sala de estar'))).toBe(true);
        expect(raw.includes(Buffer.from('Sup3rS3cretPanelPw'))).toBe(false);
        expect(raw.includes(Buffer.from('panel.example'))).toBe(false);
    });

    it('signs sessions that expire, and refuses changed ones', async () => {
        const { id } = await store.createConfig('Casa', 'a long password');
        const token = store.signSession(id);
        expect(store.verifySession(token)).toBe(id);
        const [, exp, mac] = token.split('.');
        const other = store.newId();
        expect(store.verifySession(`${other}.${exp}.${mac}`)).toBeNull();
        expect(store.verifySession(`${id}.${Number(exp) + 1}.${mac}`)).toBeNull();
        expect(store.verifySession(`${id}.${exp}.${mac.slice(0, -2)}AA`)).toBeNull();
        expect(store.verifySession(store.signSession(id, Date.now() - 13 * 3600 * 1000))).toBeNull();
        expect(store.verifySession('garbage')).toBeNull();
    });
});
