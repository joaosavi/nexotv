import { describe, it, expect, vi, afterEach } from 'vitest';

// Real address checks: ALLOW_LOCAL_URLS stays off here whatever the local .env says
const mockEnv = vi.hoisted(() => ({
    ALLOW_LOCAL_URLS: false,
    EPG_FETCH_TIMEOUT_MS: 5000,
    EPG_MAX_BYTES: 10 * 1024 * 1024,
    EPG_UPDATE_INTERVAL_MS: 8 * 3600 * 1000,
}));
vi.mock('../../src/config/env', () => ({ default: mockEnv, repoRoot: '/tmp' }));

import dns from 'dns';
import { loadExtraGuides, extraGuideStatus, clearExtraGuides } from '../../src/curation/guides';

afterEach(() => {
    vi.restoreAllMocks();
    clearExtraGuides();
});

describe('extra guides of a curation profile', () => {
    it('refuses a public guide URL that redirects to a private address', async () => {
        vi.spyOn(dns.promises, 'lookup').mockResolvedValue({ address: '93.184.216.34', family: 4 } as any);
        const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
            new Response(null, { status: 302, headers: { location: 'http://169.254.169.254/latest/meta-data/' } }),
        );
        await loadExtraGuides(['https://guide.example/br.xml']);
        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(fetchMock.mock.calls[0][1]).toMatchObject({ redirect: 'manual' });
        expect(extraGuideStatus(['https://guide.example/br.xml'])).toEqual([
            { host: 'guide.example', channels: 0, error: 'Blocked host: 169.254.169.254' },
        ]);
    });

    it('follows a redirect to another public address', async () => {
        vi.spyOn(dns.promises, 'lookup').mockResolvedValue({ address: '93.184.216.34', family: 4 } as any);
        const now = Date.now();
        const t = (ms: number) => new Date(ms).toISOString().replace(/[-:T]/g, '').slice(0, 14) + ' +0000';
        const xml = `<tv><programme start="${t(now - 60000)}" stop="${t(now + 3600000)}" channel="a.br"><title>A</title></programme></tv>`;
        vi.spyOn(globalThis, 'fetch')
            .mockResolvedValueOnce(new Response(null, { status: 301, headers: { location: 'https://cdn.example/br.xml' } }))
            .mockResolvedValueOnce(new Response(xml, { status: 200 }));
        await loadExtraGuides(['https://guide.example/br.xml']);
        expect(extraGuideStatus(['https://guide.example/br.xml'])).toEqual([{ host: 'guide.example', channels: 1 }]);
    });
});
