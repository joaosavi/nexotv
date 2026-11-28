/**
 * Curation profile: the file a self-hoster writes (or saves from the editor) to
 * rename, regroup, hide and re-logo the channels of an installation. It lives in
 * CURATION_DIR/<profile>/profile.json and is applied after the provider fetch, so
 * the cached provider data stays untouched and a refresh never loses the curation.
 *
 * Matching is plain text after normalizeName(), never a regex: Node has no regex
 * timeout, and a file with a catastrophic pattern would stall every request.
 */

export const LIMITS = {
    profileBytes: 256 * 1024,
    /** Categories + channel rules + sources + hide entries, counted together. */
    entries: 2000,
    text: 200,
    logoBytes: 200 * 1024,
    logosPerProfile: 1000,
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

export interface ChannelSource {
    /** Provider channel name, compared after normalizeName(). */
    match: string;
    /** Text shown for this source in the stream list, such as "Full HD". */
    label?: string;
}

export interface ChannelRule {
    name: string;
    category?: string;
    /** A file in the profile's logos folder, or an http(s) URL. */
    logo?: string;
    sources: ChannelSource[];
}

export interface Profile {
    categories: CategoryRule[];
    /** What happens to provider groups no category takes: kept as they come, or hidden. */
    otherGroups: 'keep' | 'hide';
    hideGroups: string[];
    hideChannels: string[];
    channels: ChannelRule[];
}

export type ParseResult = { ok: true; profile: Profile } | { ok: false; errors: string[] };

/** Lowercase, no accents, single spaces. "BAND  HDTV+" and "band hdtv+" are the same name. */
export function normalizeName(value: string): string {
    return value.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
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
            return match ? { match, ...(label ? { label } : {}) } : null;
        }).filter((s): s is ChannelSource => s !== null);
        if (sources.length === 0) errors.push(`${where}.sources needs at least one provider channel.`);
        if (!name) return null;
        return { name, ...(category ? { category } : {}), ...(logo ? { logo } : {}), sources };
    }).filter((c): c is ChannelRule => c !== null);

    const hideGroups = textList(input.hideGroups, 'hideGroups');
    const hideChannels = textList(input.hideChannels, 'hideChannels');

    const entries = categories.length + categories.reduce((n, c) => n + c.groups.length, 0) +
        channels.length + channels.reduce((n, c) => n + c.sources.length, 0) +
        hideGroups.length + hideChannels.length;
    if (entries > LIMITS.entries) errors.push(`The profile has ${entries} entries; the limit is ${LIMITS.entries}.`);

    if (errors.length) return { ok: false, errors };
    return { ok: true, profile: { categories, otherGroups, hideGroups, hideChannels, channels } };
}
