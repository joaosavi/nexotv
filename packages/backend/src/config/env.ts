import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';

// Walk up from __dirname until we find pnpm-workspace.yaml (monorepo root).
// Works for both tsx (src/config/) and compiled (dist/src/config/) contexts.
function findRepoRoot(startDir: string): string {
    let dir = startDir;
    while (true) {
        if (fs.existsSync(path.join(dir, 'pnpm-workspace.yaml'))) return dir;
        const parent = path.dirname(dir);
        if (parent === dir) return startDir; // filesystem root: fallback
        dir = parent;
    }
}
const repoRoot = findRepoRoot(__dirname);
dotenv.config({ path: path.join(repoRoot, '.env') });

// 100,000 entries is a 12.5 MB profile and request body; a larger value would leave the body without a limit
const MAX_ENTRIES_CEILING = 100000;

function maxEntries(raw: string | undefined): number {
    if (raw === undefined || raw === '') return 2000;
    const value = raw.trim();
    if (/^[1-9]\d*$/.test(value) && Number(value) <= MAX_ENTRIES_CEILING) return Number(value);
    console.warn(`[CONFIG] CURATION_MAX_ENTRIES="${raw}" is not a whole number from 1 to ${MAX_ENTRIES_CEILING}; using 2000`);
    return 2000;
}

const env = {
    PORT: parseInt(process.env.PORT || '7000', 10),
    DEBUG: (process.env.DEBUG_MODE || '').toLowerCase() === 'true',
    CACHE_ENABLED: (process.env.CACHE_ENABLED || 'true').toLowerCase() !== 'false',
    CACHE_TTL_MS: parseInt(process.env.CACHE_TTL_MS || '86400000', 10),
    MAX_CACHE_ENTRIES: parseInt(process.env.MAX_CACHE_ENTRIES || '300', 10),
    ADDON_NAME: process.env.ADDON_NAME || 'NexoTV',
    ADDON_DESCRIPTION: process.env.ADDON_DESCRIPTION || 'Stream your IPTV channels in Stremio',
    ADDON_LOGO_URL: process.env.ADDON_LOGO_URL || 'https://raw.githubusercontent.com/joaosavi/nexotv/refs/heads/main/packages/frontend/public/assets/logo.svg',
    ADDON_BACKGROUND_URL: process.env.ADDON_BACKGROUND_URL || 'https://raw.githubusercontent.com/joaosavi/nexotv/refs/heads/main/packages/frontend/public/assets/background.png',
    LOGO_CACHE_ENABLED: (process.env.LOGO_CACHE_ENABLED || 'true').toLowerCase() !== 'false',
    CONFIG_SECRET: process.env.CONFIG_SECRET || null,
    IP_RATE_LIMIT_ENABLED: (process.env.IP_RATE_LIMIT_ENABLED || 'true').toLowerCase() !== 'false',
    IP_RATE_LIMIT_WINDOW_MS: parseInt(process.env.IP_RATE_LIMIT_WINDOW_MS || '300000', 10),
    IP_RATE_LIMIT_MAX: parseInt(process.env.IP_RATE_LIMIT_MAX || '300', 10),
    TOKEN_RATE_LIMIT_ENABLED: (process.env.TOKEN_RATE_LIMIT_ENABLED || 'true').toLowerCase() !== 'false',
    TOKEN_RATE_LIMIT_WINDOW_MS: parseInt(process.env.TOKEN_RATE_LIMIT_WINDOW_MS || '60000', 10),
    TOKEN_RATE_LIMIT_MAX: parseInt(process.env.TOKEN_RATE_LIMIT_MAX || '60', 10),
    SQLITE_PATH: process.env.SQLITE_PATH || null,
    SQLITE_GC_INTERVAL_MS: parseInt(process.env.SQLITE_GC_INTERVAL_MS || '21600000', 10),
    SQLITE_VACUUM_INTERVAL_MS: parseInt(process.env.SQLITE_VACUUM_INTERVAL_MS || '604800000', 10),
    IPTV_ORG_CACHE_TTL_MS: parseInt(process.env.IPTV_ORG_CACHE_TTL_MS || '') || 86400000,
    M3U_CACHE_TTL_MS: parseInt(process.env.M3U_CACHE_TTL_MS || '') || 86400000,
    M3U_DOWNLOAD_TIMEOUT_MS: parseInt(process.env.M3U_DOWNLOAD_TIMEOUT_MS || '180000', 10),
    M3U_MAX_BYTES: parseInt(process.env.M3U_MAX_BYTES || '209715200', 10),
    M3U_INCLUDE_VOD: (process.env.M3U_INCLUDE_VOD || 'false').toLowerCase() === 'true',
    ALLOW_LOCAL_URLS: (process.env.ALLOW_LOCAL_URLS || 'false').toLowerCase() === 'true',
    DATA_MEMORY_TTL_MS: parseInt(process.env.DATA_MEMORY_TTL_MS || '300000', 10),
    UPDATE_INTERVAL_MS: parseInt(process.env.UPDATE_INTERVAL_MS || '14400000', 10),
    MIN_UPDATE_INTERVAL_MS: parseInt(process.env.MIN_UPDATE_INTERVAL_MS || '1800000', 10),
    EPG_UPDATE_INTERVAL_MS: parseInt(process.env.EPG_UPDATE_INTERVAL_MS || '') || 28800000,
    EPG_MAX_BYTES: parseInt(process.env.EPG_MAX_BYTES || '104857600', 10),
    EPG_NATIVE_ENABLED: (process.env.EPG_NATIVE_ENABLED || 'false').toLowerCase() === 'true',
    EPG_NATIVE_DAYS: Math.min(Math.max(parseInt(process.env.EPG_NATIVE_DAYS || '2', 10) || 2, 1), 7),
    CATALOG_PAGE_SIZE: parseInt(process.env.CATALOG_PAGE_SIZE || '100', 10),
    FETCH_TIMEOUT_MS: parseInt(process.env.FETCH_TIMEOUT_MS || '30000', 10),
    EPG_FETCH_TIMEOUT_MS: parseInt(process.env.EPG_FETCH_TIMEOUT_MS || '60000', 10),
    LOGO_TIMEOUT_MS: parseInt(process.env.LOGO_TIMEOUT_MS || '10000', 10),
    METRICS_SAMPLE_INTERVAL_MS: parseInt(process.env.METRICS_SAMPLE_INTERVAL_MS || '30000', 10),
    METRICS_WARN_HEAP_MB: parseInt(process.env.METRICS_WARN_HEAP_MB || '512', 10),
    METRICS_CRITICAL_HEAP_MB: parseInt(process.env.METRICS_CRITICAL_HEAP_MB || '768', 10),
    ADMIN_SECRET: process.env.ADMIN_SECRET || null,
    // Public origin of this instance, such as https://tv.example.com, for the links it hands out
    // (configureUrl, curated logos). Unset, the request's origin is used; set it behind a proxy
    // that does not forward the public Host header.
    PUBLIC_URL: (process.env.PUBLIC_URL || '').replace(/\/+$/, '') || null,
    // Self-host only: folder of curation profiles. Unset, no curation code runs and no route exists.
    CURATION_DIR: process.env.CURATION_DIR || null,
    // Origin for curated logo URLs, such as https://tv.example.com. Unset, PUBLIC_URL or the request's origin is used.
    CURATION_PUBLIC_URL: (process.env.CURATION_PUBLIC_URL || '').replace(/\/+$/, '') || null,
    // Most entries one curation profile may hold; the size limits of a profile grow with it.
    CURATION_MAX_ENTRIES: maxEntries(process.env.CURATION_MAX_ENTRIES),
    // Self-host only: saved configurations with several lists at /customize. Needs CONFIG_SECRET.
    CUSTOMIZE_ENABLED: (process.env.CUSTOMIZE_ENABLED || 'false').toLowerCase() === 'true',
    // SQLite file of the saved configurations; opened only when CUSTOMIZE_ENABLED is true.
    CUSTOMIZE_DB: process.env.CUSTOMIZE_DB || path.join(repoRoot, 'data', 'customize.db'),
};

export { repoRoot };
export default env;
