import express, { Express, Router, Request, Response, NextFunction } from 'express';
import rateLimit from '../middleware/limit';
import type { RateLimitRequestHandler } from 'express-rate-limit';
import fs from 'fs';
import path from 'path';
import env from '../config/env';
import { makeLogger } from '../utils/logger';
import createAddon from '../addon/builder';
import { runCheck } from '../addon/check';
import { applyCuration, Channel } from '../curation/apply';
import { Profile, normalizeName } from '../curation/schema';
import * as store from '../customize/store';
import {
    ConfigData, GuideConfig, parseConfigData, parseCustomizeProfile, parseGuide, parseList, parseLists, parseName, passwordError,
} from '../customize/schema';
import { collectLists, fetchGuide, listAddonConfig } from '../providers/multiProvider';

const log = makeLogger();

// Resolve in both dev (src/routes) and prod (dist/src/routes)
const isDist = __dirname.split(path.sep).includes('dist');
const SPA_DIST = isDist
    ? path.join(__dirname, '..', '..', '..', '..', 'frontend', 'dist-customize')
    : path.join(__dirname, '..', '..', '..', 'frontend', 'dist-customize');

const WINDOW_MS = 15 * 60 * 1000;
const WRONG_PASSWORD = 'Wrong password.';
const TOO_MANY = 'Too many wrong passwords. Wait 15 minutes.';

interface Limiters { perIp: RateLimitRequestHandler; global: RateLimitRequestHandler; create: RateLimitRequestHandler }

/**
 * Ten wrong passwords per IP and forty in total every 15 minutes, as for the
 * curation routes: X-Forwarded-For is trusted, so the global bucket stops a
 * client that claims a new address on every request. Right passwords do not count.
 */
function makeLimiters(): Limiters {
    const common = {
        windowMs: WINDOW_MS,
        skipSuccessfulRequests: true,
        standardHeaders: false,
        legacyHeaders: false,
        validate: false,
        message: { error: TOO_MANY, triesLeft: 0 },
    } as const;
    return {
        perIp: rateLimit({ ...common, max: 10, requestPropertyName: 'rateLimitIp' }),
        global: rateLimit({ ...common, max: 40, keyGenerator: () => 'customize', requestPropertyName: 'rateLimitGlobal' }),
        // New configurations: twenty per IP per hour keeps a stranger from filling the disk
        create: rateLimit({ windowMs: 3600 * 1000, max: 20, standardHeaders: false, legacyHeaders: false, validate: false, message: { error: 'Too many new configurations. Wait an hour.' } }),
    };
}

function triesLeft(req: any): number {
    return Math.max(0, Math.min(req.rateLimitIp?.remaining ?? 0, req.rateLimitGlobal?.remaining ?? 0));
}

function wrongPassword(req: Request, res: Response) {
    res.status(401).json({ error: WRONG_PASSWORD, triesLeft: triesLeft(req) });
}

/** Bearer session token: the browser never sends it on its own, so other sites cannot call the API as the owner. */
function requireSession(req: any, res: Response, next: NextFunction) {
    const header = req.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const id = token ? store.verifySession(token) : null;
    const record = id ? store.getConfig(id) : null;
    if (!record) return res.status(401).json({ error: 'Session expired. Open the configuration again.' });
    req.customize = record;
    next();
}

function sendErrors(res: Response, errors: string[]) {
    res.status(400).json({ errors });
}

/**
 * Customize routes, for self-hosted instances. Nothing is mounted unless
 * CUSTOMIZE_ENABLED is true and CONFIG_SECRET is set, so on the public
 * instance /customize/... falls through to the token router as before.
 */
export function mountCustomize(app: Express) {
    if (!store.isCustomizeActive()) return;
    const router = Router();
    router.use('/customize/api', api(makeLimiters()));
    router.use('/customize/api', (_req, res) => res.status(404).json({ error: 'Not found' }));
    if (!env.WORKER) mountPage(router);
    app.use(router);
    if (!env.WORKER) log.info(`[CUSTOMIZE] On; configurations in ${path.resolve(env.CUSTOMIZE_DB)}`);
}

function mountPage(router: Router) {
    router.use('/customize/assets', express.static(path.join(SPA_DIST, 'assets'), { fallthrough: false }));
    router.get(['/customize', '/customize/*'], (_req, res) => {
        const index = path.join(SPA_DIST, 'index.html');
        if (!fs.existsSync(index)) return res.status(503).send('Customize page not built. Run: pnpm --filter frontend build');
        res.sendFile(index);
    });
}

function api(limiters: Limiters): Router {
    const r = Router();
    const passwordGate = [limiters.global, limiters.perIp];

    r.get('/info', (_req, res) => res.json({ enabled: true }));

    r.post('/configs', limiters.create, async (req, res) => {
        const errors: string[] = [];
        const name = parseName(req.body?.name);
        if ('errors' in name) errors.push(...name.errors);
        const bad = passwordError(req.body?.password);
        if (bad) errors.push(bad);
        if ('errors' in name || errors.length) return sendErrors(res, errors);
        const { id } = await store.createConfig(name.value, req.body.password);
        res.status(201).json({ id, token: store.signSession(id) });
    });

    r.post('/session', ...passwordGate, async (req, res) => {
        const id = typeof req.body?.id === 'string' ? req.body.id.trim() : '';
        const password = typeof req.body?.password === 'string' ? req.body.password : '';
        if (!(await store.checkPassword(id, password))) return wrongPassword(req, res);
        res.json({ token: store.signSession(id) });
    });

    r.use(requireSession);

    r.get('/config', (req: any, res) => {
        const { id, name, data, updatedAt } = req.customize as store.ConfigRecord;
        res.json({ id, name, data, updatedAt });
    });

    r.put('/config', (req: any, res) => {
        const errors: string[] = [];
        const name = parseName(req.body?.name);
        if ('errors' in name) errors.push(...name.errors);
        const data = parseConfigData(req.body?.data);
        if ('errors' in data) errors.push(...data.errors);
        if ('errors' in name || 'errors' in data) return sendErrors(res, errors);
        const updatedAt = store.updateConfig(req.customize.id, name.value, data.value);
        if (updatedAt === null) return res.status(404).json({ error: 'Not found' });
        res.json({ updatedAt });
    });

    r.put('/password', ...passwordGate, async (req: any, res) => {
        const current = typeof req.body?.current === 'string' ? req.body.current : '';
        if (!(await store.checkPassword(req.customize.id, current))) return wrongPassword(req, res);
        const bad = passwordError(req.body?.next, 'next');
        if (bad) return sendErrors(res, [bad]);
        await store.setPassword(req.customize.id, req.body.next);
        // Sessions opened with the old password end; this one continues with a new token
        res.json({ token: store.signSession(req.customize.id) });
    });

    // The same build and check as /:token/check.json, for one list of the draft
    r.post('/lists/check', async (req, res) => {
        const list = parseList(req.body?.list);
        if ('errors' in list) return sendErrors(res, list.errors);
        try {
            const iface = await createAddon(listAddonConfig(list.value));
            const check = await runCheck(iface.addonInstance);
            res.json({
                status: check.ok ? 'ok' : 'error',
                ...(check.error ? { message: check.error } : {}),
                channels: check.channels,
                groups: check.groups,
                withGuide: check.channelsWithGuide,
            });
        } catch (e: any) {
            log.error('[CUSTOMIZE] List check failed:', e.message);
            res.json({ status: 'error', message: 'The list could not be checked.', channels: 0, groups: 0, withGuide: 0 });
        }
    });

    r.post('/channels', async (req, res) => {
        const lists = parseLists(req.body?.data);
        if ('errors' in lists) return sendErrors(res, lists.errors);
        const collected = await collectLists(lists.value);
        res.json({
            lists: collected.lists.map(({ list, channels, groups, error }) => {
                const byGroup = new Map<string, Array<{ id: string; name: string; logo?: string }>>(groups.map(g => [g, []]));
                for (const c of channels) {
                    const g = groupOf(c);
                    if (!byGroup.has(g)) byGroup.set(g, []);
                    const logo = logoOf(c);
                    byGroup.get(g)!.push({ id: c.id, name: String(c.name ?? ''), ...(logo ? { logo } : {}) });
                }
                return {
                    id: list.id,
                    name: list.name,
                    groups: [...byGroup].map(([name, chs]) => ({ name, channels: chs })),
                    ...(error ? { error } : {}),
                };
            }),
        });
    });

    r.post('/guides/check', async (req: any, res) => {
        const url = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
        const guide = parseGuide({ id: 'check', name: 'check', url });
        if ('errors' in guide) return sendErrors(res, ['url must be an http(s) URL.']);
        const record = req.customize as store.ConfigRecord;
        const others = record.data.guides.filter(g => g.url !== guide.value.url);
        const [{ epgData, error }, collected, otherGuides] = await Promise.all([
            fetchGuide(guide.value.url),
            collectLists(record.data.lists),
            Promise.all(others.map(g => fetchGuide(g.url))),
        ]);
        // The guide id a channel's rule sets, by the rule's sources (list and name, or name in any list)
        const ruleGuide = new Map<string, string>();
        for (const rule of record.data.profile.channels) {
            if (!rule.guide) continue;
            for (const s of rule.sources) {
                const key = `${s.list ?? ''}\u0000${normalizeName(s.match)}`;
                if (!ruleGuide.has(key)) ruleGuide.set(key, rule.guide);
            }
        }
        const has = (epg: Record<string, any[]>, id?: string) => !!id && Array.isArray(epg[id]) && epg[id].length > 0;
        const matches: Array<{ channel: string; guideId: string }> = [];
        let matched = 0;
        let withoutGuide = 0;
        for (const c of collected.channels) {
            const name = normalizeName(String(c.name ?? ''));
            const wanted = ruleGuide.get(`${c.list ?? ''}\u0000${name}`) ?? ruleGuide.get(`\u0000${name}`);
            const hit = (wanted && has(epgData, wanted) ? wanted : undefined) ?? guideIdOf(c, epgData);
            const own = guideIdOf(c, collected.epgData) ?? (wanted && (has(collected.epgData, wanted) || otherGuides.some(g => has(g.epgData, wanted))) ? wanted : undefined);
            if (hit) {
                matched++;
                if (matches.length < 50) matches.push({ channel: String(c.name ?? ''), guideId: hit });
            }
            if (!own && !hit) withoutGuide++;
        }
        res.json({
            status: error ? 'error' : 'ok',
            ...(error ? { message: error } : {}),
            // Channels in this guide, and the configuration's channels it covers
            channels: Object.keys(epgData).length,
            listChannels: collected.channels.length,
            matched,
            withoutGuide,
            matches,
            // Every channel id of the guide, for the channel panel's guide picker
            ids: Object.keys(epgData).slice(0, 5000),
        });
    });

    r.post('/preview', async (req, res) => {
        const data = parseConfigData(req.body?.data);
        if ('errors' in data) return sendErrors(res, data.errors);
        res.json(await preview(data.value));
    });

    r.get('/export', (req: any, res) => {
        const { data } = req.customize as store.ConfigRecord;
        res.setHeader('Content-Disposition', 'attachment; filename="nexotv-customize.json"');
        // A guide URL can carry a login (user:pass@, ?token=, xmltv.php?username=&password=): the file is meant to be shared
        const profile = { ...data.profile, guides: (data.profile.guides ?? []).map(withoutCredentials) };
        // loginRemoved tells the import of this file that the address lost a login on the way out
        const guides = data.guides.map(g => {
            const url = withoutCredentials(g.url);
            return { ...g, url, ...(url !== g.url ? { loginRemoved: true } : {}) };
        });
        res.json({ nexotv: 'customize', version: 1, profile, guides });
    });

    r.post('/import/preview', (req: any, res) => {
        const mode = req.body?.mode;
        if (mode !== 'replace' && mode !== 'add') return sendErrors(res, ['mode must be "replace" or "add".']);
        const result = importPreview(req.body?.file, mode, (req.customize as store.ConfigRecord).data);
        if ('errors' in result) return sendErrors(res, result.errors);
        res.json(result);
    });

    return r;
}

/** The URL without user, password and query string, the places a login travels in a guide URL. */
export function withoutCredentials(raw: string): string {
    try {
        const u = new URL(raw);
        u.username = '';
        u.password = '';
        u.search = '';
        u.hash = '';
        return u.toString();
    } catch {
        return raw.split(/[?#]/)[0];
    }
}

/** Host and path of a URL: the same guide with or without its login. */
function addressOf(raw: string): string {
    try {
        const u = new URL(raw);
        return `${u.host.toLowerCase()}${u.pathname}`;
    } catch {
        return raw.split(/[?#]/)[0];
    }
}

function groupOf(c: any): string {
    return String(c.category || c.attributes?.['group-title'] || '').trim();
}

function logoOf(c: any): string | undefined {
    const raw = c.attributes?.['tvg-logo'] || c.logo;
    return typeof raw === 'string' && /^https?:\/\//i.test(raw.trim()) ? raw.trim() : undefined;
}

function guideIdOf(c: any, epg: Record<string, any[]>): string | undefined {
    for (const id of [c.attributes?.['tvg-id'], c.attributes?.['tvg-name']]) {
        if (id && epg[id]?.length) return id;
    }
    return undefined;
}

function urlsOf(c: any): string[] {
    if (Array.isArray(c.urls) && c.urls.length) return c.urls;
    return c.url ? [c.url] : [];
}

/** What Stremio will show for a draft, without saving it. */
async function preview(data: ConfigData) {
    const collected = await collectLists(data.lists);
    for (const guide of data.guides) {
        const { epgData } = await fetchGuide(guide.url);
        for (const [id, programmes] of Object.entries(epgData)) if (!(id in collected.epgData)) collected.epgData[id] = programmes;
    }
    const source = collected.channels as Channel[];
    const byId = new Map(source.map(c => [c.id, c]));
    const byUrl = new Map<string, Channel>();
    for (const c of source) for (const u of urlsOf(c)) if (!byUrl.has(u)) byUrl.set(u, c);

    const options = { idPrefix: 'preview', logoUrl: (logo: string) => (/^https?:\/\//i.test(logo) ? logo : undefined) };
    const list = applyCuration(source, collected.groupOrder, data.profile, options);
    const own = new Set([...data.profile.categories.map(c => c.name), ...data.profile.channels.map(c => c.category).filter(Boolean) as string[]]);

    const catalogs = list.genres.filter(g => own.has(g)).map(name => ({
        name,
        channels: list.channels.filter(c => c.category === name).map(c => {
            const logo = logoOf(c);
            const guide = guideIdOf(c, collected.epgData);
            const variants = Array.isArray(c.variants) ? c.variants as Array<{ url: string; label: string }> : null;
            const streams = variants
                ? variants.map(v => ({ label: v.label, channel: String(byUrl.get(v.url)?.name ?? ''), list: String(byUrl.get(v.url)?.list ?? '') }))
                : urlsOf(c).map((_u, i, all) => {
                    const from = byId.get(c.id);
                    return { label: all.length > 1 ? `Link ${i + 1}` : 'Live', channel: String(from?.name ?? c.name), list: String(from?.list ?? '') };
                });
            return { id: c.id, name: c.name, ...(logo ? { logo } : {}), ...(guide ? { guide } : {}), streams };
        }),
    }));

    // Channels no category or channel rule takes, counted as if the profile kept them
    const kept = data.profile.otherGroups === 'keep' ? list : applyCuration(source, collected.groupOrder, { ...data.profile, otherGroups: 'keep' }, options);
    const otherCount = kept.channels.filter(c => !own.has(c.category as string)).length;

    const hideGroups = new Set(data.profile.hideGroups.map(normalizeName));
    const hideChannels = new Set(data.profile.hideChannels.map(normalizeName));
    const hidden = source
        .filter(c => hideGroups.has(normalizeName(groupOf(c))) || hideChannels.has(normalizeName(String(c.name ?? ''))))
        .slice(0, 1000)
        .map(c => ({ id: c.id, name: String(c.name ?? ''), list: String(c.list ?? '') }));

    return {
        catalogs,
        other: { count: otherCount, shown: data.profile.otherGroups === 'keep' },
        hidden,
        unmatched: list.report.unmatched,
    };
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * The draft after importing a file: an export of this page, or a bare
 * profile.json of a curation profile (3.2.0). Logo files of a curation profile
 * have no URL here, so they are dropped and listed in `skipped`.
 */
function importPreview(file: unknown, mode: 'replace' | 'add', current: ConfigData) {
    if (!isRecord(file)) return { errors: ['file must be a JSON object.'] };
    const isExport = file.nexotv === 'customize';
    if (isExport && file.version !== 1) return { errors: ['This export comes from a newer version of NexoTV.'] };
    const rawProfile = isExport ? file.profile : file;
    const rawGuides = isExport && Array.isArray(file.guides) ? file.guides : [];
    const skipped: Array<{ name: string; reason: string }> = [];
    // Imported, with something to fix by hand
    let warnings: Array<{ name: string; reason: string }> = [];
    // Kept apart: the add mode drops the warnings of skipped channels by name, and a group can share a channel's name
    const groupWarnings: Array<{ name: string; reason: string }> = [];

    // Logo file names (curation profiles) cannot be served by Customize
    const isLogoFileName = (logo: unknown) => typeof logo === 'string' && !/^https?:\/\//i.test(logo.trim());
    let profileInput: unknown = rawProfile;
    if (isRecord(rawProfile) && Array.isArray(rawProfile.channels)) {
        profileInput = {
            ...rawProfile,
            channels: rawProfile.channels.map((c: unknown) => {
                if (isRecord(c) && isLogoFileName(c.logo)) {
                    warnings.push({ name: String(c.name ?? ''), reason: `Imported without its logo: ${c.logo} is a file, and Customize takes logo URLs.` });
                    const { logo: _logo, ...rest } = c;
                    return rest;
                }
                return c;
            }),
        };
    }
    // A group logo is only a logo, so one with a file name is left out whole
    if (isRecord(profileInput) && Array.isArray(profileInput.groupLogos)) {
        profileInput = {
            ...profileInput,
            groupLogos: profileInput.groupLogos.filter((g: unknown) => {
                if (!isRecord(g) || !isLogoFileName(g.logo)) return true;
                groupWarnings.push({ name: String(g.group ?? ''), reason: `Group logo not imported: ${g.logo} is a file, and Customize takes logo URLs.` });
                return false;
            }),
        };
    }
    const parsed = parseCustomizeProfile(profileInput);
    if ('errors' in parsed) return { errors: parsed.errors };
    const imported = parsed.value;

    // The export left out a guide's login. Only the guide with the same id and address gets it back:
    // one address (xmltv.php) can serve several logins, so the address alone would pick one at random.
    const LOGIN_MISSING = 'The export left out its login. Add it in Lists, Guides.';
    const guides: GuideConfig[] = [];
    // The To check line of each guide, by its index in guides: two guides can share a name
    const guideWarnings = new Map<number, { name: string; reason: string }>();
    rawGuides.forEach((g: unknown, i: number) => {
        const r = parseGuide(g, `guides[${i}]`);
        if ('errors' in r) {
            skipped.push({ name: isRecord(g) && typeof g.name === 'string' ? g.name : `Guide ${i + 1}`, reason: r.errors.join(' ') });
            return;
        }
        if (!isRecord(g) || g.loginRemoved !== true) {
            guides.push(r.value);
            return;
        }
        const own = current.guides.find(x => x.id === r.value.id && addressOf(x.url) === addressOf(r.value.url));
        if (!own) {
            const warning = { name: r.value.name, reason: LOGIN_MISSING };
            guideWarnings.set(guides.length, warning);
            warnings.push(warning);
        }
        guides.push({ ...r.value, url: own?.url ?? r.value.url });
    });
    // Profile guides are bare URLs: a clean one takes back the login only from a single known URL at its address
    if (imported.guides?.length) {
        const known = [...new Set([...current.guides.map(g => g.url), ...(current.profile.guides ?? [])])];
        imported.guides = imported.guides.map(url => {
            if (withoutCredentials(url) !== url) return url;
            const logins = known.filter(k => k !== url && addressOf(k) === addressOf(url));
            if (logins.length === 1) return logins[0];
            if (logins.length > 1) warnings.push({ name: url, reason: LOGIN_MISSING });
            return url;
        });
    }

    let profile: Profile;
    let nextGuides: GuideConfig[];
    let removed = { catalogs: 0, channelEdits: 0, guides: 0 };
    let added = { catalogs: 0, merged: 0, channels: 0, guides: 0 };
    if (mode === 'replace') {
        profile = imported;
        nextGuides = guides;
        removed = { catalogs: current.profile.categories.length, channelEdits: current.profile.channels.length, guides: current.guides.length };
        added = { catalogs: imported.categories.length, merged: 0, channels: imported.channels.length, guides: guides.length };
    } else {
        const categories = current.profile.categories.map(c => ({ ...c, groups: [...c.groups] }));
        for (const cat of imported.categories) {
            const same = categories.find(c => normalizeName(c.name) === normalizeName(cat.name));
            if (same) {
                added.merged++;
                for (const g of cat.groups) if (!same.groups.some(x => normalizeName(x) === normalizeName(g))) same.groups.push(g);
            } else {
                categories.push(cat);
                added.catalogs++;
            }
        }
        const channels = [...current.profile.channels];
        for (const rule of imported.channels) {
            if (channels.some(c => normalizeName(c.name) === normalizeName(rule.name))) {
                skipped.push({ name: rule.name, reason: 'A channel with this name is already in your configuration' });
                // A channel left out has nothing left to fix
                warnings = warnings.filter(w => normalizeName(w.name) !== normalizeName(rule.name));
                continue;
            }
            channels.push(rule);
            added.channels++;
        }
        const union = (a: string[], b: string[]) => [...a, ...b.filter(x => !a.some(y => normalizeName(y) === normalizeName(x)))];
        profile = {
            ...current.profile,
            categories,
            channels,
            hideGroups: union(current.profile.hideGroups, imported.hideGroups),
            hideChannels: union(current.profile.hideChannels, imported.hideChannels),
            keepSeparate: union(current.profile.keepSeparate, imported.keepSeparate),
        };
        const groupLogos = [...(current.profile.groupLogos ?? [])];
        for (const g of imported.groupLogos ?? []) {
            if (groupLogos.some(x => normalizeName(x.group) === normalizeName(g.group))) {
                skipped.push({ name: g.group, reason: 'A logo for this group is already in your configuration' });
                continue;
            }
            groupLogos.push(g);
        }
        if (groupLogos.length) profile.groupLogos = groupLogos;
        nextGuides = [...current.guides];
        for (const [i, g] of guides.entries()) {
            if (nextGuides.some(x => addressOf(x.url) === addressOf(g.url))) {
                skipped.push({ name: g.name, reason: 'A guide at this address is already in your configuration' });
                warnings = warnings.filter(w => w !== guideWarnings.get(i));
                continue;
            }
            let id = g.id;
            for (let n = 2; nextGuides.some(x => x.id === id); n++) id = `${g.id.slice(0, 10)}${n}`;
            nextGuides.push({ ...g, id });
            added.guides++;
        }
    }

    const data = parseConfigData({ ...current, profile, guides: nextGuides });
    if ('errors' in data) return { errors: data.errors };
    return {
        catalogs: imported.categories.length,
        channels: imported.channels.length,
        logoUrls: imported.channels.filter(c => c.logo).length,
        guides: guides.length,
        // Lists never come from a file: the configuration keeps its own
        lists: current.lists.length,
        skipped,
        warnings: [...warnings, ...groupWarnings],
        removed,
        added,
        data: data.value,
    };
}
