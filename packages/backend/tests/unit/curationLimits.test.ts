import { describe, it, expect, afterEach, vi } from 'vitest';

// LIMITS is read once from the environment when the module loads, so each case loads it again
async function load(value: string | undefined) {
    vi.resetModules();
    if (value === undefined) delete process.env.CURATION_MAX_ENTRIES;
    else process.env.CURATION_MAX_ENTRIES = value;
    return import('../../src/curation/schema');
}

const hides = (n: number) => ({ hideChannels: Array.from({ length: n }, (_, i) => `c${i}`) });

describe('CURATION_MAX_ENTRIES', () => {
    const saved = process.env.CURATION_MAX_ENTRIES;
    afterEach(() => {
        if (saved === undefined) delete process.env.CURATION_MAX_ENTRIES;
        else process.env.CURATION_MAX_ENTRIES = saved;
        vi.resetModules();
    });

    it('keeps 2,000 entries, 256 KB per profile and a 512 KB request body when unset', async () => {
        const { LIMITS, parseProfile } = await load(undefined);
        expect(LIMITS.entries).toBe(2000);
        expect(LIMITS.profileBytes).toBe(256 * 1024);
        expect(LIMITS.bodyBytes).toBe(512 * 1024);
        expect('errors' in parseProfile(hides(2000))).toBe(false);
        const over = parseProfile(hides(2001));
        expect('errors' in over && over.errors).toEqual(['The profile has 2001 entries; the limit is 2000.']);
    });

    it('reads the entry limit from the variable and grows the size limits with it', async () => {
        const { LIMITS, parseProfile } = await load('6000');
        expect(LIMITS.entries).toBe(6000);
        expect(LIMITS.profileBytes).toBe(768 * 1024);
        expect(LIMITS.bodyBytes).toBe(1024 * 1024);
        expect('errors' in parseProfile(hides(5000))).toBe(false);
        const over = parseProfile(hides(6001));
        expect('errors' in over && over.errors).toEqual(['The profile has 6001 entries; the limit is 6000.']);
    });

    it('keeps the default size limits when the variable lowers the entry limit', async () => {
        const { LIMITS, parseProfile } = await load('100');
        expect(LIMITS.entries).toBe(100);
        expect(LIMITS.profileBytes).toBe(256 * 1024);
        expect(LIMITS.bodyBytes).toBe(512 * 1024);
        expect('errors' in parseProfile(hides(101))).toBe(true);
    });

    it.each(['', 'abc', '0', '-5', '2.5k', '2500.5', '100001', '99999999999999999999'])('falls back to 2,000 for %j', async value => {
        const { LIMITS } = await load(value);
        expect(LIMITS.entries).toBe(2000);
        expect(LIMITS.bodyBytes).toBe(512 * 1024);
    });

    it('accepts the value with spaces around it', async () => {
        const { LIMITS } = await load(' 3000 ');
        expect(LIMITS.entries).toBe(3000);
    });
});
