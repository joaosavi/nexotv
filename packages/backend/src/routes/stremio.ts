import { REUSE_BUILDS } from '../addon/M3UEPGAddon';
import { Router } from 'express';
import { getRouter } from 'stremio-addon-sdk';
import { tokenLimiter } from '../middleware/rateLimiter';
import crypto from 'crypto';
import { tryParseConfigToken } from '../utils/cryptoConfig';
import createAddon from '../addon/builder';
import env from '../config/env';
import { makeLogger } from '../utils/logger';
import LRUCache from '../utils/lruCache';
import { runCheck } from '../addon/check';
import { isCustomizeActive, getConfig } from '../customize/store';
import { multiAddonConfig } from '../providers/multiProvider';

const log = makeLogger();
const router = Router();

const INTERFACE_TTL_MS = env.CACHE_TTL_MS;
const interfaceCache = new LRUCache({ max: env.MAX_CACHE_ENTRIES, ttl: INTERFACE_TTL_MS });
const tokenHashCache = new Map<string, string>();

function maybeDecryptConfig(token: string) {
    return tryParseConfigToken(token);
}

const STATIC_PREFIXES = new Set(['css', 'js', 'html', 'logo', 'images', 'fonts', 'assets']);

function isConfigToken(token: string) {
    if (!token) return false;
    if (STATIC_PREFIXES.has(token.toLowerCase())) return false;
    if (token.startsWith('enc:')) return true;
    if (token.length < 4) return false;
    return true;
}

const CFG_TOKEN = /^cfg_([A-Za-z0-9_-]{22})$/;

/** The configuration id of a cfg_ token, only while Customize is on; otherwise null. */
function customizeId(token: string): string | null {
    const m = CFG_TOKEN.exec(token);
    return m && isCustomizeActive() ? m[1] : null;
}

router.use('/:token', async (req: any, res, next) => {
    const { token } = req.params;
    if (!isConfigToken(token)) return next('route');
    if (req.path.startsWith('/configure')) return next();

    let config: any;
    let ifaceKey: string | undefined;
    const cfgId = customizeId(token);
    if (cfgId) {
        // A saved configuration: the id is the secret, no password needed
        const record = getConfig(cfgId);
        if (!record) return res.status(404).json({ error: 'Unknown configuration' });
        // Only a reused interface needs to observe later profile edits.
        const built = multiAddonConfig(record, REUSE_BUILDS
            ? () => getConfig(cfgId)?.data.profile ?? null
            : () => record.data.profile);
        config = built.config;
        ifaceKey = built.key;
        req.customizeId = cfgId;
    } else {
        try {
            config = maybeDecryptConfig(token);
        } catch (e: any) {
            const tokenHash = crypto.createHash('sha256').update(token).digest('hex').slice(0, 8);
            log.debug('Config parse failed', `[token:${tokenHash}…]`, e.message);
            return res.status(400).json({ error: 'Invalid configuration token' });
        }
        config.provider = config.provider || 'xtream';

        ifaceKey = REUSE_BUILDS ? tokenHashCache.get(token) : undefined;
        if (!ifaceKey) {
            ifaceKey = 'iface:' + crypto.createHash('md5').update(token).digest('hex');
            if (REUSE_BUILDS && tokenHashCache.size < env.MAX_CACHE_ENTRIES) tokenHashCache.set(token, ifaceKey);
        }
    }

    let iface = REUSE_BUILDS ? interfaceCache.get(ifaceKey) : null;
    if (!iface) {
        try {
            log.debug('Building addon interface (cache miss)', ifaceKey);
            iface = await createAddon(config);
            if (REUSE_BUILDS) {
                interfaceCache.set(ifaceKey, iface);
            }
        } catch (e) {
            console.error('[SERVER] Addon build failed:', e);
            return res.status(500).json({ error: 'Addon build error' });
        }
    } else {
        log.debug('Interface cache hit', ifaceKey);
    }

    // Curated logos are served by this host, so their URLs need its origin
    if (iface.addonInstance?.curationName) {
        iface.addonInstance.publicBaseUrl = env.CURATION_PUBLIC_URL ?? `${req.protocol}://${req.get('host')}`;
    }

    req.addonInterface = iface;
    req.configToken = token;
    req.userConfig = config;

    next();
});

import logoRouter from './logo';
router.use(logoRouter);

router.get('/:token/manifest.json', tokenLimiter, async (req: any, res) => {
    const iface = req.addonInterface;
    if (!iface) return res.status(500).json({ error: 'Interface not ready' });
    // A curation profile edited since the last build changes the genres
    if (iface.addonInstance?.isCurated) await iface.addonInstance.refreshCuratedGenres();

    if (!iface._cleanManifest) {
        const m = JSON.parse(JSON.stringify(iface.manifest));
        if (m.behaviorHints) {
            delete m.behaviorHints.configurationRequired;
        }
        iface._cleanManifest = m;
    }
    const manifest = JSON.parse(JSON.stringify(iface._cleanManifest));
    const baseUrl = `${req.protocol}://${req.get('host')}`;
    if (manifest.behaviorHints) {
        manifest.behaviorHints.configureUrl = req.customizeId
            ? `${baseUrl}/customize`
            : `${baseUrl}/${req.configToken}/configure`;
    }
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    res.end(JSON.stringify(manifest));
});

// The configure page calls this before it offers the install: the check runs the
// same build as Stremio, so the install that follows hits a warm cache.
router.get('/:token/check.json', tokenLimiter, async (req: any, res) => {
    const addon = req.addonInterface?.addonInstance;
    if (!addon) return res.status(500).json({ error: 'Interface not ready' });
    try {
        res.json(await runCheck(addon));
    } catch (e: any) {
        log.error('[CHECK] Failed:', e.message);
        res.status(500).json({ error: 'Check failed' });
    }
});

router.use('/:token', tokenLimiter, (req: any, res, next) => {
    const iface = req.addonInterface;
    if (!iface) return res.status(500).json({ error: 'Interface not ready' });

    const sdkRouter = getRouter(iface);
    sdkRouter(req, res, (err: any) => {
        if (err) {
            console.error('[SERVER] Router error:', err);
            res.status(500).json({ error: 'Addon error' });
        } else {
            res.status(404).json({ error: 'Not found' });
        }
    });
});

export default router;
