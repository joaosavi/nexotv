/**
 * configureUrl behind a proxy that forwards a Host header without the domain,
 * as BeamUp does (`<id>-nexotv` instead of `<id>-nexotv.baby-beamup.club`).
 */
import { describe, it, expect, vi, beforeAll, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import type { Express } from 'express';

const mockEnv = vi.hoisted(() => ({
  CONFIG_SECRET: null as string | null,
  CACHE_ENABLED: false,
  CACHE_TTL_MS: 21600000,
  MAX_CACHE_ENTRIES: 10,
  IP_RATE_LIMIT_ENABLED: false,
  IP_RATE_LIMIT_WINDOW_MS: 300000,
  IP_RATE_LIMIT_MAX: 300,
  TOKEN_RATE_LIMIT_ENABLED: false,
  TOKEN_RATE_LIMIT_WINDOW_MS: 60000,
  TOKEN_RATE_LIMIT_MAX: 60,
  ADDON_NAME: 'TestAddon',
  ADDON_DESCRIPTION: 'Test description',
  ADDON_LOGO_URL: 'https://example.com/logo.png',
  ADDON_BACKGROUND_URL: 'https://example.com/bg.png',
  ALLOW_LOCAL_URLS: false,
  DEBUG: false,
  LOGO_CACHE_ENABLED: true,
  DATA_MEMORY_TTL_MS: 300000,
  SQLITE_PATH: null,
  SQLITE_GC_INTERVAL_MS: 21600000,
  SQLITE_VACUUM_INTERVAL_MS: 604800000,
  IPTV_ORG_CACHE_TTL_MS: 21600000,
  M3U_CACHE_TTL_MS: 21600000,
  PORT: 7000,
  PUBLIC_URL: null as string | null,
}));

vi.mock('../../src/config/env', () => ({ default: mockEnv, repoRoot: '/tmp' }));

const mockCreateAddon = vi.hoisted(() => vi.fn());
vi.mock('../../src/addon/builder', () => ({ default: mockCreateAddon }));

import pagesRouter from '../../src/routes/pages';
import stremioRouter from '../../src/routes/stremio';

const TOKEN = Buffer.from('{"provider":"m3u"}').toString('base64url');
const PROXY_HOST = 'abc123-nexotv';
const PUBLIC = 'https://abc123-nexotv.example.club';

function fakeIface() {
  return {
    manifest: {
      id: 'test.nexotv',
      name: 'Test Addon',
      version: '1.0.0',
      resources: ['catalog', 'stream', 'meta'],
      types: ['tv'],
      catalogs: [],
      behaviorHints: { configurable: true, configurationRequired: true },
    },
  };
}

/** A GET as the proxy sends it: the app name as Host, the scheme in X-Forwarded-Proto. */
function viaProxy(app: Express, path: string) {
  return request(app).get(path).set('Host', PROXY_HOST).set('X-Forwarded-Proto', 'https');
}

describe('configureUrl behind a proxy that drops the domain', () => {
  let app: Express;

  beforeAll(() => {
    mockCreateAddon.mockImplementation(async () => fakeIface());
    app = express();
    app.set('trust proxy', 1);
    app.use(pagesRouter);
    app.use(stremioRouter);
  });

  afterEach(() => {
    mockEnv.PUBLIC_URL = null;
  });

  it('uses PUBLIC_URL in the manifest without config', async () => {
    mockEnv.PUBLIC_URL = PUBLIC;
    const res = await viaProxy(app, '/manifest.json');
    expect(res.status).toBe(200);
    expect(res.body.behaviorHints.configureUrl).toBe(`${PUBLIC}/configure`);
  });

  it('uses PUBLIC_URL in the manifest with config', async () => {
    mockEnv.PUBLIC_URL = PUBLIC;
    const res = await viaProxy(app, `/${TOKEN}/manifest.json`);
    expect(res.status).toBe(200);
    expect(JSON.parse(res.text).behaviorHints.configureUrl).toBe(`${PUBLIC}/${TOKEN}/configure`);
  });

  it('keeps the request origin when PUBLIC_URL is unset', async () => {
    const root = await viaProxy(app, '/manifest.json');
    expect(root.body.behaviorHints.configureUrl).toBe(`https://${PROXY_HOST}/configure`);
    const withConfig = await viaProxy(app, `/${TOKEN}/manifest.json`);
    expect(JSON.parse(withConfig.text).behaviorHints.configureUrl).toBe(`https://${PROXY_HOST}/${TOKEN}/configure`);
  });
});
