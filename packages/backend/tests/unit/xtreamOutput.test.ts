import { describe, it, expect } from 'vitest';
import { parseList } from '../../src/customize/schema';
import { listAddonConfig } from '../../src/providers/multiProvider';
import { createCacheKey, createStorageKey } from '../../src/addon/M3UEPGAddon';

const panel = { id: 'x', name: 'Panel', provider: 'xtream', xtreamUrl: 'http://panel.example', xtreamUsername: 'joe', xtreamPassword: 'PanelSecretPw1' };

describe('stream format of an Xtream list', () => {
    it('keeps MPEG-TS on a Customize list and passes it to the list build', () => {
        const r = parseList({ ...panel, xtreamOutput: 'ts' });
        expect(r.ok && r.value.xtreamOutput).toBe('ts');
        expect(r.ok && listAddonConfig(r.value).xtreamOutput).toBe('ts');
    });

    it('stores nothing for HLS, the default', () => {
        const r = parseList({ ...panel, xtreamOutput: 'm3u8' });
        expect(r.ok && 'xtreamOutput' in r.value).toBe(false);
    });

    it('refuses any other value', () => {
        const r = parseList({ ...panel, xtreamOutput: 'mp4' });
        expect('errors' in r && r.errors).toEqual(['list.xtreamOutput must be "m3u8" or "ts".']);
    });

    it('keeps the channel ids and separates the stored data, which holds the stream URLs', () => {
        const hls = { provider: 'xtream', xtreamUrl: 'http://panel.example', xtreamUsername: 'joe', xtreamPassword: 'pw' };
        const ts = { ...hls, xtreamOutput: 'ts' as const };
        expect(createCacheKey(ts)).toBe(createCacheKey(hls));
        expect(createStorageKey(ts)).not.toBe(createStorageKey(hls));
        expect(createStorageKey({ ...hls, xtreamOutput: 'm3u8' })).toBe(createStorageKey(hls));
    });
});
