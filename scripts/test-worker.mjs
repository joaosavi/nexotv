import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { unstable_dev } from 'wrangler';

test('Workers installation, provider cache and saved configurations', async t => {
    let downloads = 0;
    let guideHits = 0;
    let socketRetries = 0;
    let guideSocketRetries = 0;
    const socketPassword = 'fixture +&';
    const xmltv = () => {
        const time = offset => new Date(Date.now() + offset).toISOString().replace(/[-:T]/g, '').slice(0, 14) + ' +0000';
        return '<tv><programme channel="demo" start="' + time(-60000) +
            '" stop="' + time(60000) + '"><title>Live news</title></programme></tv>';
    };
    const provider = createServer((req, res) => {
        if (req.url === '/guide.xml.gz') {
            guideHits++;
            return res.end(gzipSync(xmltv()));
        }
        if (req.url.startsWith('/xmltv.php?')) {
            if (req.headers['cf-worker']) {
                res.writeHead(403, { 'content-type': 'text/html', server: 'cloudflare' });
                return res.end('<h1>Forbidden</h1>');
            }
            const params = new URL(req.url, 'http://localhost').searchParams;
            if (params.get('username') !== 'socket' || params.get('password') !== socketPassword) {
                res.writeHead(401);
                return res.end();
            }
            guideSocketRetries++;
            const body = gzipSync(xmltv());
            res.writeHead(200, { 'content-type': 'application/xml', 'content-encoding': 'gzip' });
            res.write(body.subarray(0, 3));
            return res.end(body.subarray(3));
        }
        if (req.url.startsWith('/player_api.php')) {
            const params = new URL(req.url, 'http://localhost').searchParams;
            if (params.get('username') === 'socket' && req.headers['cf-worker']) {
                res.writeHead(403, { 'content-type': 'text/html', server: 'cloudflare' });
                return res.end('<h1>Forbidden</h1>');
            }
            if (params.get('username') === 'socket' && req.headers['user-agent'] !== 'node') {
                res.writeHead(403, { 'content-type': 'text/html' });
                return res.end('<h1>Forbidden</h1>');
            }
            const channels = req.url.includes('get_live_streams');
            const data = JSON.stringify(channels
                ? [{ name: 'Demo', stream_id: 42, category_id: '1', epg_channel_id: 'demo' }]
                : [{ category_id: '1', category_name: 'News' }]);
            if (params.get('username') === 'socket') {
                socketRetries++;
                // Panels may compress large stream lists while categories remain plain.
                const body = channels ? gzipSync(data) : Buffer.from(data);
                res.writeHead(200, { 'Content-Type': 'application/json', ...(channels && { 'Content-Encoding': 'gzip' }) });
                res.write(body.subarray(0, 3));
                return res.end(body.subarray(3));
            }
            return res.end(data);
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

    const epgUrl = new URL('/guide.xml.gz', m3uUrl).href;
    const guide = await json('/encrypt', { ...source, enableEpg: true, epgUrl });
    const guided = '/' + guide.token;
    assert.equal((await json(guided + '/check.json')).programmes, 1);
    const catalog = await json(guided + '/catalog/tv/iptv_channels.json');
    const { meta } = await json(guided + '/meta/tv/' + catalog.metas[0].id + '.json');
    assert.match(meta.description, /Live news/);
    assert.equal(guideHits, 1);

    const panel = { provider: 'xtream', xtreamUrl: new URL(m3uUrl).origin, xtreamUsername: 'demo' };
    const checkPanel = async xtreamPassword => {
        const { token } = await json('/encrypt', { ...panel, xtreamPassword });
        const { metas } = await json('/' + token + '/catalog/tv/iptv_channels.json');
        assert.equal(metas[0]?.name, 'Demo');
        assert.deepEqual(metas[0].genres, ['News']);
        const { streams } = await json('/' + token + '/stream/tv/' + metas[0].id + '.json');
        assert.ok(streams[0].url.endsWith('/demo/' + xtreamPassword + '/42.m3u8'));
    };
    await Promise.all(['first', 'second'].map(checkPanel));
    const socketPanel = { ...panel, xtreamUsername: 'socket', xtreamPassword: socketPassword, enableEpg: true };
    const direct = await json('/encrypt', socketPanel);
    const directCheck = await json('/' + direct.token + '/check.json');
    assert.equal(directCheck.channelsWithGuide, 1);
    assert.equal(guideSocketRetries, 1);
    const directCatalog = await json('/' + direct.token + '/catalog/tv/iptv_channels.json');
    assert.equal(directCatalog.metas[0]?.name, 'Demo');
    assert.deepEqual(directCatalog.metas[0].genres, ['News']);
    assert.equal(socketRetries, 2);

    const customGuide = await json('/encrypt', { ...socketPanel, epgUrl: panel.xtreamUrl + '/xmltv.php?custom=true' });
    const customCheck = await json('/' + customGuide.token + '/check.json');
    assert.equal(customCheck.ok, true);
    assert.equal(customCheck.channelsWithGuide, 0);
    assert.equal(guideSocketRetries, 1);

    const password = 'test-password-only';
    assert.equal((await worker.fetch('/customize/api/config')).status, 401);
    const saved = await json('/customize/api/configs', { name: 'Test', password });
    const { data } = await json('/customize/api/config', null, saved.token);
    data.lists.push({ ...source, id: 'a', name: 'List A' });
    await json('/customize/api/config', { name: 'Updated', data }, saved.token, 'PUT');
    const session = await json('/customize/api/session', { id: saved.id, password });
    assert.equal((await json('/customize/api/config', null, session.token)).name, 'Updated');
    assert.equal((await json('/cfg_' + saved.id + '/manifest.json')).catalogs[0].name, 'Updated');
});
