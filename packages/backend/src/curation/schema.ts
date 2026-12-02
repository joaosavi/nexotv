/**
 * Curation profile: the file a self-hoster writes (or saves from the editor) to
 * rename, regroup, hide and re-logo the channels of an installation. It lives in
 * CURATION_DIR/<profile>/profile.json and is applied after the provider fetch, so
 * the cached provider data stays untouched and a refresh never loses the curation.
 *
 * Matching is plain text after normalizeName(), never a regex: Node has no regex
 * timeout, and a file with a catastrophic pattern would stall every request.
 */

import env from '../config/env';

const DEFAULT_ENTRIES = 2000;
const DEFAULT_PROFILE_KB = 256;
// Room for the rest of a request that carries a profile (a Customize configuration's lists and guides)
const BODY_OVERHEAD_KB = 256;
// Whole KB, so the error messages that print the limit in KB stay round
const profileKb = Math.max(DEFAULT_PROFILE_KB, Math.ceil(env.CURATION_MAX_ENTRIES * DEFAULT_PROFILE_KB / DEFAULT_ENTRIES));

export const LIMITS = {
    /** 256 KB at the default 2,000 entries, and in proportion above it. */
    profileBytes: profileKb * 1024,
    /** Request body limit of the server: a saved profile must fit in it. */
    bodyBytes: (profileKb + BODY_OVERHEAD_KB) * 1024,
    /** Categories + channel rules + sources + hide entries, counted together (CURATION_MAX_ENTRIES). */
    entries: env.CURATION_MAX_ENTRIES,
    text: 200,
    logoBytes: 200 * 1024,
    logosPerProfile: 1000,
    guides: 3,
} as const;

const PROFILE_NAME = /^[a-z0-9][a-z0-9-]{0,39}$/;
const LOGO_FILE = /^[a-z0-9][a-z0-9._-]{0,63}\.(png|webp)$/;
const HTTP_URL = /^https?:\/\/\S+$/i;

export function isProfileName(value: unknown): value is string {
    return typeof value === 'string' && PROFILE_NAME.test(value);
}

export function isLogoFile(value: unknown): value is string {
    return typeof value === 'string' && LOGO_FILE.test(value) && !value.includes('..');
}

export interface CategoryRule {
    name: string;
    /** Provider groups whose channels move into this category. */
    groups: string[];
}

/** A logo for every channel of one provider group that no channel rule gives a logo. */
export interface GroupLogo {
    /** Provider group, compared after normalizeName(). */
    group: string;
    /** A file in the profile's logos folder, or an http(s) URL. */
    logo: string;
}

export interface ChannelSource {
    /** Provider channel name, compared after normalizeName(). */
    match: string;
    /** Text shown for this source in the stream list, such as "Full HD". */
    label?: string;
    /**
     * Id of the list the channel comes from, in a Customize configuration with
     * several lists. Unset, the source matches the name in any list.
     */
    list?: string;
}

/**
 * One channel in Stremio. With one source it renames, moves or re-logos that
 * provider channel; with several, they become one channel whose streams are the
 * sources in this order, each labelled.
 */
export interface ChannelRule {
    name: string;
    category?: string;
    /** A file in the profile's logos folder, or an http(s) URL. */
    logo?: string;
    /**
     * Channel id in the provider guide or in one of the profile's guides, for a
     * channel the provider sends without a guide id or with the wrong one.
     */
    guide?: string;
    sources: ChannelSource[];
}

/** Quality markers at the end of a provider name, as the automatic merge reads them. */
export const VARIANT_TOKENS = ['4K', 'UHD', 'FHD', 'HD+', 'HD', 'SD', 'H265', 'ALT'] as const;
export type VariantToken = typeof VARIANT_TOKENS[number] | 'NONE';

/**
 * Stream order inside an automatic merge, best first: Stremio's Watch live opens
 * the first stream. A name with no marker sits after HD, and a backup ("+",
 * "( Alter )") after it.
 */
export const VARIANT_ORDER: readonly VariantToken[] = ['4K', 'UHD', 'FHD', 'H265', 'HD+', 'HD', 'NONE', 'ALT', 'SD'];

export interface Profile {
    categories: CategoryRule[];
    /** What happens to provider groups no category takes: kept as they come, or hidden. */
    otherGroups: 'keep' | 'hide';
    hideGroups: string[];
    hideChannels: string[];
    channels: ChannelRule[];
    /**
     * Merges channels of one group whose names differ only by a quality marker
     * ("Channel HD", "Channel HD+", "Channel UHD") into one channel. Off by default.
     */
    mergeVariants: boolean;
    /** Stream labels per marker, such as { "UHD": "Full HD (HEVC)" }; the marker itself otherwise. */
    variantLabels: Partial<Record<VariantToken, string>>;
    /** Provider channel names the automatic merge leaves alone. */
    keepSeparate: string[];
    /** Extra XMLTV guides (http(s) URLs), read after the provider guide for the channels it lacks. */
    guides: string[];
    /**
     * Logos by provider group, for groups whose channel names change every day (one channel per
     * event): a name rule would match today only.
     */
    groupLogos?: GroupLogo[];
}

export type ParseResult = { ok: true; profile: Profile } | { ok: false; errors: string[] };

/** Lowercase, no accents, single spaces. "BAND  HDTV+" and "band hdtv+" are the same name. */
export function normalizeName(value: string): string {
    return value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Validates untrusted JSON into a Profile, with every error found rather than the first. */
export function parseProfile(input: unknown): ParseResult {
    const errors: string[] = [];
    if (!isRecord(input)) return { ok: false, errors: ['The profile must be a JSON object.'] };

    const text = (value: unknown, where: string, required = true): string | undefined => {
        if (value === undefined && !required) return undefined;
        if (typeof value !== 'string' || !value.trim()) {
            errors.push(`${where} must be a non-empty text.`);
            return undefined;
        }
        if (value.length > LIMITS.text) {
            errors.push(`${where} is longer than ${LIMITS.text} characters.`);
            return undefined;
        }
        return value.trim();
    };
    const textList = (value: unknown, where: string): string[] => {
        if (value === undefined) return [];
        if (!Array.isArray(value)) {
            errors.push(`${where} must be a list.`);
            return [];
        }
        return value.map((v, i) => text(v, `${where}[${i}]`)).filter((v): v is string => v !== undefined);
    };
    const list = (value: unknown, where: string): unknown[] => {
        if (value === undefined) return [];
        if (!Array.isArray(value)) {
            errors.push(`${where} must be a list.`);
            return [];
        }
        return value;
    };

    const categories: CategoryRule[] = list(input.categories, 'categories').map((raw, i) => {
        const where = `categories[${i}]`;
        if (!isRecord(raw)) {
            errors.push(`${where} must be an object.`);
            return null;
        }
        const name = text(raw.name, `${where}.name`);
        const groups = textList(raw.groups, `${where}.groups`);
        return name ? { name, groups } : null;
    }).filter((c): c is CategoryRule => c !== null);

    const seen = new Set<string>();
    for (const c of categories) {
        const key = normalizeName(c.name);
        if (seen.has(key)) errors.push(`Category "${c.name}" appears twice.`);
        seen.add(key);
    }

    let otherGroups: Profile['otherGroups'] = 'keep';
    if (input.otherGroups !== undefined) {
        if (input.otherGroups === 'keep' || input.otherGroups === 'hide') otherGroups = input.otherGroups;
        else errors.push('otherGroups must be "keep" or "hide".');
    }

    const channels: ChannelRule[] = list(input.channels, 'channels').map((raw, i) => {
        const where = `channels[${i}]`;
        if (!isRecord(raw)) {
            errors.push(`${where} must be an object.`);
            return null;
        }
        const name = text(raw.name, `${where}.name`);
        const category = text(raw.category, `${where}.category`, false);
        let logo = text(raw.logo, `${where}.logo`, false);
        if (logo !== undefined && !isLogoFile(logo) && !HTTP_URL.test(logo)) {
            errors.push(`${where}.logo must be a .png or .webp file name (lowercase, no folders) or an http(s) URL.`);
            logo = undefined;
        }
        const sources: ChannelSource[] = list(raw.sources, `${where}.sources`).map((s, j) => {
            const sw = `${where}.sources[${j}]`;
            if (!isRecord(s)) {
                errors.push(`${sw} must be an object.`);
                return null;
            }
            const match = text(s.match, `${sw}.match`);
            const label = text(s.label, `${sw}.label`, false);
            const list = text(s.list, `${sw}.list`, false);
            return match ? { match, ...(label ? { label } : {}), ...(list ? { list } : {}) } : null;
        }).filter((s): s is ChannelSource => s !== null);
        const guide = text(raw.guide, `${where}.guide`, false);
        if (sources.length === 0) errors.push(`${where}.sources needs at least one provider channel.`);
        if (!name) return null;
        return { name, ...(category ? { category } : {}), ...(logo ? { logo } : {}), ...(guide ? { guide } : {}), sources };
    }).filter((c): c is ChannelRule => c !== null);

    const hideGroups = textList(input.hideGroups, 'hideGroups');
    const hideChannels = textList(input.hideChannels, 'hideChannels');
    const keepSeparate = textList(input.keepSeparate, 'keepSeparate');
    const guides = textList(input.guides, 'guides');
    guides.forEach((url, i) => {
        if (!HTTP_URL.test(url)) errors.push(`guides[${i}] must be an http(s) URL.`);
    });
    if (guides.length > LIMITS.guides) errors.push(`guides has ${guides.length} URLs; the limit is ${LIMITS.guides}.`);

    const groupLogos: GroupLogo[] = list(input.groupLogos, 'groupLogos').map((raw, i) => {
        const where = `groupLogos[${i}]`;
        if (!isRecord(raw)) {
            errors.push(`${where} must be an object.`);
            return null;
        }
        const group = text(raw.group, `${where}.group`);
        const logo = text(raw.logo, `${where}.logo`);
        if (logo !== undefined && !isLogoFile(logo) && !HTTP_URL.test(logo)) {
            errors.push(`${where}.logo must be a .png or .webp file name (lowercase, no folders) or an http(s) URL.`);
            return null;
        }
        return group && logo ? { group, logo } : null;
    }).filter((g): g is GroupLogo => g !== null);
    const logoGroups = new Set<string>();
    for (const g of groupLogos) {
        const key = normalizeName(g.group);
        if (logoGroups.has(key)) errors.push(`groupLogos: group "${g.group}" appears twice.`);
        logoGroups.add(key);
    }

    let mergeVariants = false;
    if (input.mergeVariants !== undefined) {
        if (typeof input.mergeVariants === 'boolean') mergeVariants = input.mergeVariants;
        else errors.push('mergeVariants must be true or false.');
    }
    const variantLabels: Profile['variantLabels'] = {};
    if (input.variantLabels !== undefined) {
        if (!isRecord(input.variantLabels)) errors.push('variantLabels must be an object.');
        else {
            for (const [key, value] of Object.entries(input.variantLabels)) {
                if (![...VARIANT_TOKENS, 'NONE'].includes(key)) {
                    errors.push(`variantLabels.${key} is not a marker; use ${[...VARIANT_TOKENS, 'NONE'].join(', ')}.`);
                    continue;
                }
                const label = text(value, `variantLabels.${key}`);
                if (label) variantLabels[key as VariantToken] = label;
            }
        }
    }

    const entries = categories.length + categories.reduce((n, c) => n + c.groups.length, 0) +
        channels.length + channels.reduce((n, c) => n + c.sources.length, 0) +
        hideGroups.length + hideChannels.length + keepSeparate.length + guides.length + groupLogos.length;
    if (entries > LIMITS.entries) errors.push(`The profile has ${entries} entries; the limit is ${LIMITS.entries}.`);

    if (errors.length) return { ok: false, errors };
    return {
        ok: true,
        profile: {
            categories, otherGroups, hideGroups, hideChannels, channels, mergeVariants, variantLabels, keepSeparate, guides,
            // Only when given: a saved profile without it keeps the JSON it had
            ...(input.groupLogos !== undefined ? { groupLogos } : {}),
        },
    };
}

const MARKER_TAIL: Array<[RegExp, VariantToken]> = [
    [/\s*\(\s*alter(nativ[oa])?\s*\)$/, 'ALT'],
    [/\s+4k$/, '4K'],
    [/\s+uhd$/, 'UHD'],
    [/\s+fhd$/, 'FHD'],
    [/\s+hd\s*\+$/, 'HD+'],
    [/\s+hd$/, 'HD'],
    [/\s+sd$/, 'SD'],
    [/\s+(h\.?265|hevc)$/, 'H265'],
    [/\+$/, 'ALT'],
];

/**
 * Splits a normalized provider name into the channel and its quality marker:
 * "band hdtv uhd" gives ["band hdtv", "UHD"], "futura ( alter )" gives
 * ["futura", "ALT"]. Fixed patterns anchored at the end, so no backtracking.
 */
export function splitVariant(normalized: string): [string, VariantToken] {
    let name = normalized;
    let token: VariantToken = 'NONE';
    for (let i = 0; i < 3; i++) {
        const hit = MARKER_TAIL.find(([re]) => re.test(name));
        if (!hit) break;
        const rest = name.replace(hit[0], '').trim();
        if (!rest) break;
        name = rest;
        if (token === 'NONE') token = hit[1];
    }
    return [name, token];
}
