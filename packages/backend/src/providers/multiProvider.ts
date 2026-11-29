/**
 * The combined addon of a Customize configuration (provider 'multi').
 *
 * Each list is built with createAddon(), the same build a Lite install of that
 * list gets, so both share the provider cache. The channels keep the list's own
 * ids (unique across lists, and the same as in the list's Lite install) and get
 * a `list` field with the list id. The lists' guides and the extra guides of the
 * configuration go into one epgData; the first one that has a channel id wins.
 */
import crypto from 'crypto';
import env from '../config/env';
import createAddon from '../addon/builder';
import { AddonConfig, createCacheKey, orderGroups } from '../addon/M3UEPGAddon';
import { createManifest } from '../addon/manifest';
import { SourceReport } from '../addon/sourceReport';
import LRUCache from '../utils/lruCache';
import { loadGuide } from './guide';
import type { Profile } from '../curation/schema';
import type { ConfigRecord } from '../customize/store';
import type { GuideConfig, ListConfig } from '../customize/schema';

export interface MultiSpec {
    configId: string;
    name: string;
    /** Hash of everything but the profile: a change rebuilds the addon. */
    fingerprint: string;
    lists: ListConfig[];
    guides: GuideConfig[];
    /** The configuration's profile, the same object until the configuration is saved again. */
    profile: () => Profile | null;
}

const ID_LETTERS: Record<ListConfig['provider'], string> = { xtream: 'xc', m3u: 'm3', 'iptv-org': 'io' };

/** The Lite config of one list: the same fields, so the build and its cache are shared. */
export function listAddonConfig(list: ListConfig): AddonConfig {
    const { id: _id, name: _name, ...fields } = list;
    return { ...fields };
}

/** The install config and interface cache key of a saved configuration. */
export function multiAddonConfig(record: ConfigRecord, profile: () => Profile | null): { config: AddonConfig; key: string } {
    const { lists, guides, posterShape } = record.data;
    const fingerprint = crypto.createHash('sha256')
        .update(JSON.stringify({ name: record.name, lists, guides, posterShape: posterShape ?? null }))
        .digest('hex').slice(0, 16);
    const multi: MultiSpec = { configId: record.id, name: record.name, fingerprint, lists, guides, profile };
    return {
        config: { provider: 'multi', catalogName: record.name, ...(posterShape ? { posterShape } : {}), multi },
        key: `cfg:${record.id}:${fingerprint}`,
    };
}

/** Manifest of the combined addon: the configuration name, and the id prefixes of every list. */
export function multiManifest(config: AddonConfig, idPrefix: string) {
    const spec = config.multi!;
    const manifest: any = createManifest(idPrefix, spec.name, false, true);
    manifest.name = spec.name;
    const prefixes = spec.lists.map(l => `${ID_LETTERS[l.provider]}${createCacheKey(listAddonConfig(l)).slice(0, 8)}_`);
    manifest.idPrefixes = [...new Set([...prefixes, `cu${idPrefix}_`])];
    return manifest;
}

export interface ListResult {
    list: ListConfig;
    /** The list's own channels, untouched. */
    channels: any[];
    groups: string[];
    error?: string;
}

export interface Collected {
    /** Copies of every list's channels, tagged with `list`, in list order. */
    channels: any[];
    groupOrder: string[];
    epgData: Record<string, any[]>;
    lists: ListResult[];
}

function shiftProgrammes(programmes: any[], offsetHours: number) {
    if (!offsetHours) return programmes;
    const ms = offsetHours * 3600000;
    return programmes.map(p => ({ ...p, start: p.start + ms, stop: p.stop + ms }));
}

function addGuide(target: Record<string, any[]>, source: Record<string, any[]>, offsetHours = 0) {
    for (const [id, programmes] of Object.entries(source)) {
        if (!(id in target)) target[id] = shiftProgrammes(programmes, offsetHours);
    }
}

/**
 * Builds every list (from the shared cache when it is warm) and joins them.
 * A list that fails is reported and left out; the others still load.
 */
export async function collectLists(lists: ListConfig[], report?: SourceReport): Promise<Collected> {
    const out: Collected = { channels: [], groupOrder: [], epgData: {}, lists: [] };
    for (const list of lists) {
        const started = Date.now();
        const label = `List ${list.name}`;
        try {
            const iface = await createAddon(listAddonConfig(list));
            const addon = iface.addonInstance;
            await addon.ensureDataLoaded();
            await addon.ensureEpgLoaded();
            const channels: any[] = addon.channels;
            if (!channels.length) {
                const failed = addon.lastReport?.steps.find((s: any) => s.status === 'fail');
                const error = failed?.detail ?? 'The list has no live channels right now.';
                out.lists.push({ list, channels: [], groups: [], error });
                report?.fail('list', label, started, error);
                continue;
            }
            const groups = orderGroups(channels, addon.groupOrder, list.provider === 'iptv-org');
            const reformat = !!addon.config.reformatLogos;
            for (const c of channels) out.channels.push({ ...c, list: list.id, ...(reformat ? { reformatLogos: true } : {}) });
            for (const g of groups) if (!out.groupOrder.includes(g)) out.groupOrder.push(g);
            addGuide(out.epgData, addon.epgData, Number(addon.config.epgOffsetHours) || 0);
            out.lists.push({ list, channels, groups });
            report?.ok('list', label, started, `${channels.length} channels`);
        } catch (e: any) {
            const error = e?.name === 'SourceError' ? e.message : 'The list could not be loaded.';
            out.lists.push({ list, channels: [], groups: [], error });
            report?.fail('list', label, started, error);
        }
    }
    return out;
}

/** Parsed extra guides by URL, so a preview does not download them again. */
const guideCache = new LRUCache({ max: 10, ttl: env.EPG_UPDATE_INTERVAL_MS });

/**
 * Downloads one XMLTV guide (or takes it from the cache unless `fresh`).
 * Never throws: a failure comes back as `error`, with a message safe to show.
 */
export async function fetchGuide(url: string, fresh = false, log?: any): Promise<{ epgData: Record<string, any[]>; error?: string }> {
    if (!fresh) {
        const hit = guideCache.get(url);
        if (hit) return { epgData: hit };
    }
    const holder: any = { lastEpgUpdate: null, nativeEpg: false, epgData: {}, log };
    const report = new SourceReport();
    await loadGuide(holder, report, { url, custom: true });
    const failed = report.steps.find(s => s.status === 'fail');
    if (failed) return { epgData: {}, error: failed.detail };
    guideCache.set(url, holder.epgData);
    return { epgData: holder.epgData };
}

/** Provider entry point, called by M3UEPGAddon.updateData(). */
export async function fetchData(addonInstance: any) {
    const spec: MultiSpec | undefined = addonInstance.config.multi;
    const report: SourceReport = addonInstance.report ?? new SourceReport();
    const started = Date.now();
    if (!spec) throw report.failWith('channels', 'Live channels', started, 'The configuration is missing.');

    const collected = await collectLists(spec.lists, report);
    for (const guide of spec.guides) {
        const guideStarted = Date.now();
        const { epgData, error } = await fetchGuide(guide.url, false, addonInstance.log);
        // Step id 'guide': a failed guide leaves the addon usable
        if (error) report.fail('guide', `Guide ${guide.name}`, guideStarted, error);
        else report.ok('guide', `Guide ${guide.name}`, guideStarted, `${Object.keys(epgData).length} channels`);
        addGuide(collected.epgData, epgData);
    }

    addonInstance.channels = collected.channels;
    addonInstance.groupOrder = collected.groupOrder;
    addonInstance.epgData = collected.epgData;
    if (Object.keys(collected.epgData).length) addonInstance.lastEpgUpdate = Date.now();

    if (!collected.channels.length) {
        report.fail('channels', 'Live channels', started, spec.lists.length
            ? 'None of the lists has channels right now.'
            : 'The configuration has no lists yet.');
    } else {
        report.ok('channels', 'Live channels', started);
    }
}
