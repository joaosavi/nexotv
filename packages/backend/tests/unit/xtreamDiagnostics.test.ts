import { afterEach, describe, expect, it, vi } from 'vitest';
import env from '../../src/config/env';
import { fetchData } from '../../src/providers/xtreamProvider';

vi.mock('../../src/utils/validateUrl', () => ({ validatePublicUrl: vi.fn() }));

const config = {
    xtreamUrl: 'https://panel.example.com:8443/private-path',
    xtreamUsername: 'fixture-user',
    xtreamPassword: 'fixture-password',
};

afterEach(() => {
    env.XTREAM_DIAGNOSTICS = false;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe('Xtream request diagnostics', () => {
    it('logs both API responses and only copies allowlisted diagnostic values', async () => {
        env.XTREAM_DIAGNOSTICS = true;
        const log = vi.spyOn(console, 'log').mockImplementation(() => {});
        vi.stubGlobal('fetch', async (url: string) => {
            if (url.endsWith('get_live_categories')) return Response.json([]);
            const response = new Response('<h1>Error 1003</h1> fixture-password', {
                status: 403,
                headers: {
                    'content-type': 'text/html; fixture-user',
                    'cf-ray': '0123456789abcdef-IAD',
                    'cf-mitigated': 'challenge',
                    server: 'cloudflare',
                },
            });
            Object.defineProperty(response, 'url', {
                value: 'https://redirect.example.com/private-path?password=fixture-password',
            });
            Object.defineProperty(response, 'redirected', { value: true });
            return response;
        });

        await expect(fetchData({ config })).rejects.toThrow('HTTP 403');
        const details = log.mock.calls.map(([, , record]) => record);
        expect(details).toEqual(expect.arrayContaining([
            expect.objectContaining({ action: 'get_live_categories', status: 200 }),
            expect.objectContaining({
                action: 'get_live_streams',
                status: 403,
                origin: 'https://panel.example.com:8443',
                finalOrigin: 'https://redirect.example.com',
                redirected: true,
                contentType: 'html',
                cloudflareRay: '0123456789abcdef-IAD',
                cloudflareChallenge: true,
                responseBodyErrorCode: '1003',
            }),
        ]));
        expect(JSON.stringify(details)).not.toMatch(/fixture-user|fixture-password|private-path/);
    });

    it('leaves a rejected response unread when diagnostics are off', async () => {
        const log = vi.spyOn(console, 'log').mockImplementation(() => {});
        const rejected = new Response('error code: 1003', { status: 403 });
        vi.stubGlobal('fetch', async (url: string) =>
            url.endsWith('get_live_streams') ? rejected : Response.json([]));

        await expect(fetchData({ config })).rejects.toThrow('HTTP 403');
        expect(rejected.bodyUsed).toBe(false);
        expect(log).not.toHaveBeenCalled();
    });
});
