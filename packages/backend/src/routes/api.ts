import { Router } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import env from '../config/env';
import { encryptConfig } from '../utils/cryptoConfig';
import * as sqliteCache from '../utils/sqliteCache';
import { buildPromiseCache } from '../addon/M3UEPGAddon';
import { isCustomizeActive } from '../customize/store';

const router = Router();

router.post('/encrypt', (req, res) => {
    if (!env.CONFIG_SECRET) {
        return res.status(400).json({ error: 'Encryption not enabled on server (CONFIG_SECRET missing)' });
    }
    try {
        const jsonStr = JSON.stringify(req.body || {});
        const token = encryptConfig(jsonStr);
        if (!token) return res.status(500).json({ error: 'Encrypt failed' });
        res.json({ token });
    } catch {
        res.status(400).json({ error: 'Invalid config payload' });
    }
});

router.get('/api/addon-info', (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.json({
        name: env.ADDON_NAME,
        description: env.ADDON_DESCRIPTION,
        logoUrl: env.ADDON_LOGO_URL
    });
});

// The configure page shows its Customize link from this; it answers on every instance
router.get('/api/customize', (req, res) => {
    res.json({ enabled: isCustomizeActive() });
});

router.get('/api/capabilities', (req, res) => {
    res.json({ encryptionEnabled: !!env.CONFIG_SECRET });
});

// Resolve correctly in both dev (src/routes) and prod (dist/src/routes)
const isDist = __dirname.split(path.sep).includes('dist');
const PUBLIC_PLAYLISTS_PATH = isDist
    ? path.join(__dirname, '..', '..', '..', '..', '..', 'config', 'public-playlists.json')
    : path.join(__dirname, '..', '..', '..', '..', 'config', 'public-playlists.json');

router.get('/api/public-playlists', (req, res) => {
    try {
        const raw = fs.readFileSync(PUBLIC_PLAYLISTS_PATH, 'utf8');
        const playlists = JSON.parse(raw);
        if (!Array.isArray(playlists)) return res.json([]);
        res.json(playlists);
    } catch {
        res.json([]);
    }
});


function safeEqual(a: string, b: string) {
    const ha = crypto.createHash('sha256').update(a).digest();
    const hb = crypto.createHash('sha256').update(b).digest();
    return crypto.timingSafeEqual(ha, hb);
}

router.post('/api/admin/clear-cache', (req, res) => {
    if (env.WORKER || !env.ADMIN_SECRET) {
        return res.status(404).json({ error: 'Not found' });
    }
    // Header only: a query string ends up in access logs
    const secret = req.headers['x-admin-secret'];
    if (typeof secret !== 'string' || !safeEqual(secret, env.ADMIN_SECRET)) {
        return res.status(403).json({ error: 'Forbidden' });
    }
    try {
        // Evict all in-memory addon instances first so their timers are stopped
        const lruSize = buildPromiseCache.getSize();
        buildPromiseCache.evictLeastRecentlyUsed(lruSize);
        // Clear and vacuum SQLite
        const deleted = sqliteCache.cleanExpired();
        sqliteCache.vacuum();
        res.json({ ok: true, lruEvicted: lruSize, sqliteExpiredDeleted: deleted });
    } catch (e: any) {
        res.status(500).json({ error: e.message });
    }
});

export default router;
