import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { unstable_dev } from 'wrangler';

test('Workers installation, provider cache and saved configurations', async t => {
    let downloads = 0;
    const provider = createServer((req, res) => {
        if (req.url.startsWith('/player_api.php')) {
            const channels = req.url.includes('get_live_streams');
            return res.end(JSON.stringify(channels ? [{ name: 'Demo', stream_id: 42 }] : []));
        }
        downloads++;
        res.end('#EXTM3U\n#EXTINF:-1 tvg-id="demo",Demo\nhttps://example.org/live.ts\n');
    }).listen(0, '127.0.0.1');
    t.after(() => provider.close());
    await once(provider, 'listening');
    const m3uUrl = 'http://127.0.0.1:' + provider.address().port + '/list';
    const worker = await unstable_dev('packages/backend/worker/index.ts', {
        config: 'wrangler.jsonc',
        local: true,
        persist: false,
        vars: { CONFIG_SECRET: 'test-only-secret-for-worker', CUSTOMIZE_ENABLED: 'true', ALLOW_LOCAL_URLS: 'true' },
        experimental: { disableExperimentalWarning: true, watch: false },
    });
    t.after(() => worker.stop());

    async function json(path, body, token, method = body ? 'POST' : 'GET') {
        const res = await worker.fetch(path, {
            method,
            headers: {
                ...(body && { 'Content-Type': 'application/json' }),
                ...(token && { Authorization: 'Bearer ' + token }),
            },
            body: body && JSON.stringify(body),
        });
        assert.ok(res.ok, path + ' returned ' + res.status);
        return res.json();
    }

    assert.match(await (await worker.fetch('/configure')).text(), /NexoTV/);
    assert.match(await (await worker.fetch('/customize')).text(), /NexoTV Customize/);
    assert.equal((await json('/health')).version, (await json('/manifest.json')).version);
    assert.ok(Array.isArray(await json('/api/public-playlists')));
    const source = { provider: 'm3u', m3uUrl };
    const { token } = await json('/encrypt', source);
    assert.match(token, /^enc:/);
    const base = '/' + token;
    assert.equal((await json(base + '/check.json')).ok, true);
    assert.equal((await json(base + '/check.json')).steps[0].id, 'cache');
    assert.ok((await json(base + '/manifest.json')).behaviorHints.configureUrl.endsWith(base + '/configure'));
    const { metas } = await json(base + '/catalog/tv/iptv_channels.json');
    assert.equal(metas[0].name, 'Demo');
    const { streams } = await json(base + '/stream/tv/' + metas[0].id + '.json');
    assert.equal(streams[0].url, 'https://example.org/live.ts');
    assert.equal(downloads, 1);

    const panel = { provider: 'xtream', xtreamUrl: new URL(m3uUrl).origin, xtreamUsername: 'demo' };
    const checkPanel = async xtreamPassword => {
        const { token } = await json('/encrypt', { ...panel, xtreamPassword });
        const { metas } = await json('/' + token + '/catalog/tv/iptv_channels.json');
        const { streams } = await json('/' + token + '/stream/tv/' + metas[0].id + '.json');
        assert.ok(streams[0].url.endsWith('/demo/' + xtreamPassword + '/42.m3u8'));
    };
    await Promise.all(['first', 'second'].map(checkPanel));

    const password = 'test-password-only';
    const saved = await json('/customize/api/configs', { name: 'Test', password });
    const { data } = await json('/customize/api/config', null, saved.token);
    data.lists.push({ ...source, id: 'a', name: 'List A' });
    await json('/customize/api/config', { name: 'Updated', data }, saved.token, 'PUT');
    const session = await json('/customize/api/session', { id: saved.id, password });
    assert.equal((await json('/customize/api/config', null, session.token)).name, 'Updated');
    assert.equal((await json('/cfg_' + saved.id + '/manifest.json')).catalogs[0].name, 'Updated');
});
