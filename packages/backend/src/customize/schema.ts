/**
 * A saved configuration of the Customize page: several lists, extra XMLTV guides
 * and one curation profile applied to the channels of all lists together.
 * Validated on every write; every error found is returned, not just the first.
 */
import { LIMITS, Profile, parseProfile } from '../curation/schema';

export type ListProvider = 'xtream' | 'm3u' | 'iptv-org';
export type PosterShape = 'poster' | 'square' | 'landscape';

/** One list. The fields mean what they mean in a Lite install token. */
export interface ListConfig {
    id: string;
    name: string;
    provider: ListProvider;
    xtreamUrl?: string;
    xtreamUsername?: string;
    xtreamPassword?: string;
    /** Stored only for MPEG-TS; absent means HLS. */
    xtreamOutput?: 'ts';
    m3uUrl?: string;
    epgUrl?: string;
    enableEpg?: boolean;
    epgOffsetHours?: number;
    iptvOrgCountry?: string;
    iptvOrgCategory?: string;
    globalUserAgent?: string;
}

export interface GuideConfig {
    id: string;
    name: string;
    url: string;
}

export interface ConfigData {
    lists: ListConfig[];
    guides: GuideConfig[];
    profile: Profile;
    posterShape?: PosterShape;
}

export const CUSTOMIZE_LIMITS = {
    lists: 10,
    // The same limit as a curation profile: each guide is a full XMLTV download
    guides: 3,
    name: 80,
    url: 2048,
    field: 500,
    passwordMin: 10,
    passwordMax: 200,
} as const;

const ITEM_ID = /^[a-z0-9]{1,12}$/;
const HTTP_URL = /^https?:\/\/\S+$/i;
const PROVIDERS: ListProvider[] = ['xtream', 'm3u', 'iptv-org'];

export type Parsed<T> = { ok: true; value: T } | { ok: false; errors: string[] };

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function emptyData(): ConfigData {
    const parsed = parseProfile({});
    if ('errors' in parsed) throw new Error('empty profile does not parse');
    return { lists: [], guides: [], profile: parsed.profile };
}

/** A configuration name: 1 to 80 characters after trimming. */
export function parseName(value: unknown): Parsed<string> {
    if (typeof value !== 'string' || !value.trim()) return { ok: false, errors: ['name must be a non-empty text.'] };
    if (value.trim().length > CUSTOMIZE_LIMITS.name) return { ok: false, errors: [`name is longer than ${CUSTOMIZE_LIMITS.name} characters.`] };
    return { ok: true, value: value.trim() };
}

export function passwordError(value: unknown, field = 'password'): string | null {
    if (typeof value !== 'string') return `${field} must be a text.`;
    if (value.length < CUSTOMIZE_LIMITS.passwordMin || value.length > CUSTOMIZE_LIMITS.passwordMax) {
        return `${field} must have ${CUSTOMIZE_LIMITS.passwordMin} to ${CUSTOMIZE_LIMITS.passwordMax} characters.`;
    }
    return null;
}

/** Collects errors into `errors`, prefixed with `where`. */
function fields(errors: string[]) {
    const text = (value: unknown, where: string, max: number, required: boolean): string | undefined => {
        if (value === undefined || value === null || value === '') {
            if (required) errors.push(`${where} is required.`);
            return undefined;
        }
        if (typeof value !== 'string') {
            errors.push(`${where} must be a text.`);
            return undefined;
        }
        const v = value.trim();
        if (!v) {
            if (required) errors.push(`${where} is required.`);
            return undefined;
        }
        if (v.length > max) {
            errors.push(`${where} is longer than ${max} characters.`);
            return undefined;
        }
        return v;
    };
    const url = (value: unknown, where: string, required: boolean): string | undefined => {
        const v = text(value, where, CUSTOMIZE_LIMITS.url, required);
        if (v !== undefined && !HTTP_URL.test(v)) {
            errors.push(`${where} must be an http(s) URL.`);
            return undefined;
        }
        return v;
    };
    const id = (value: unknown, where: string): string | undefined => {
        if (typeof value !== 'string' || !ITEM_ID.test(value)) {
            errors.push(`${where} must be 1 to 12 lowercase letters or digits.`);
            return undefined;
        }
        return value;
    };
    return { text, url, id };
}

/** Validates one list, as the lists check and every write see it. */
export function parseList(input: unknown, where = 'list'): Parsed<ListConfig> {
    const errors: string[] = [];
    if (!isRecord(input)) return { ok: false, errors: [`${where} must be an object.`] };
    const f = fields(errors);
    const id = f.id(input.id, `${where}.id`);
    const name = f.text(input.name, `${where}.name`, CUSTOMIZE_LIMITS.name, true);
    const provider = PROVIDERS.includes(input.provider as ListProvider) ? input.provider as ListProvider : undefined;
    if (!provider) errors.push(`${where}.provider must be one of ${PROVIDERS.join(', ')}.`);

    const out: Partial<ListConfig> = { id, name, provider };
    if (provider === 'xtream') {
        out.xtreamUrl = f.url(input.xtreamUrl, `${where}.xtreamUrl`, true)?.replace(/\/+$/, '');
        out.xtreamUsername = f.text(input.xtreamUsername, `${where}.xtreamUsername`, CUSTOMIZE_LIMITS.field, true);
        out.xtreamPassword = f.text(input.xtreamPassword, `${where}.xtreamPassword`, CUSTOMIZE_LIMITS.field, true);
        if (input.xtreamOutput === 'ts') out.xtreamOutput = 'ts';
        else if (input.xtreamOutput !== undefined && input.xtreamOutput !== 'm3u8') errors.push(`${where}.xtreamOutput must be "m3u8" or "ts".`);
    } else if (provider === 'm3u') {
        out.m3uUrl = f.url(input.m3uUrl, `${where}.m3uUrl`, true);
        out.globalUserAgent = f.text(input.globalUserAgent, `${where}.globalUserAgent`, CUSTOMIZE_LIMITS.field, false);
    } else if (provider === 'iptv-org') {
        out.iptvOrgCountry = f.text(input.iptvOrgCountry, `${where}.iptvOrgCountry`, CUSTOMIZE_LIMITS.field, false);
        out.iptvOrgCategory = f.text(input.iptvOrgCategory, `${where}.iptvOrgCategory`, CUSTOMIZE_LIMITS.field, false);
    }
    if (provider === 'xtream' || provider === 'm3u') {
        out.epgUrl = f.url(input.epgUrl, `${where}.epgUrl`, false);
        if (input.enableEpg !== undefined) {
            if (typeof input.enableEpg === 'boolean') out.enableEpg = input.enableEpg;
            else errors.push(`${where}.enableEpg must be true or false.`);
        }
        if (input.epgOffsetHours !== undefined && input.epgOffsetHours !== '') {
            const n = typeof input.epgOffsetHours === 'string' ? Number(input.epgOffsetHours) : input.epgOffsetHours;
            if (typeof n !== 'number' || !isFinite(n) || Math.abs(n) > 48) errors.push(`${where}.epgOffsetHours must be a number from -48 to 48.`);
            else out.epgOffsetHours = n;
        }
    }
    if (errors.length) return { ok: false, errors };
    // Drop the fields left undefined, so the stored JSON stays small and stable
    const value = Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined)) as unknown as ListConfig;
    return { ok: true, value };
}

export function parseGuide(input: unknown, where = 'guide'): Parsed<GuideConfig> {
    const errors: string[] = [];
    if (!isRecord(input)) return { ok: false, errors: [`${where} must be an object.`] };
    const f = fields(errors);
    const id = f.id(input.id, `${where}.id`);
    const name = f.text(input.name, `${where}.name`, CUSTOMIZE_LIMITS.name, true);
    const url = f.url(input.url, `${where}.url`, true);
    if (errors.length) return { ok: false, errors };
    return { ok: true, value: { id: id!, name: name!, url: url! } };
}

/**
 * The profile of a configuration: a curation profile whose logos are http(s)
 * URLs (Customize has no logo upload, so a file name would point nowhere).
 */
export function parseCustomizeProfile(input: unknown): Parsed<Profile> {
    const parsed = parseProfile(input ?? {});
    if ('errors' in parsed) return { ok: false, errors: parsed.errors.map(e => `profile: ${e}`) };
    const errors: string[] = [];
    parsed.profile.channels.forEach((c, i) => {
        if (c.logo !== undefined && !HTTP_URL.test(c.logo)) errors.push(`profile: channels[${i}].logo must be an http(s) URL.`);
    });
    (parsed.profile.groupLogos ?? []).forEach((g, i) => {
        if (!HTTP_URL.test(g.logo)) errors.push(`profile: groupLogos[${i}].logo must be an http(s) URL.`);
    });
    if (Buffer.byteLength(JSON.stringify(parsed.profile)) > LIMITS.profileBytes) {
        errors.push(`profile: over ${LIMITS.profileBytes / 1024} KB.`);
    }
    if (errors.length) return { ok: false, errors };
    return { ok: true, value: parsed.profile };
}

function parseItems<T>(value: unknown, where: string, max: number, parse: (v: unknown, w: string) => Parsed<T>, errors: string[]): T[] {
    if (value === undefined) return [];
    if (!Array.isArray(value)) {
        errors.push(`${where} must be a list.`);
        return [];
    }
    if (value.length > max) errors.push(`${where} has ${value.length} items; the limit is ${max}.`);
    const out: T[] = [];
    value.forEach((raw, i) => {
        const r = parse(raw, `${where}[${i}]`);
        if ('errors' in r) errors.push(...r.errors);
        else out.push(r.value);
    });
    const ids = new Set<string>();
    for (const item of out as Array<{ id: string }>) {
        if (ids.has(item.id)) errors.push(`${where}: id "${item.id}" appears twice.`);
        ids.add(item.id);
    }
    return out;
}

/** Only the lists of a draft, for the endpoints that read the providers. */
export function parseLists(input: unknown): Parsed<ListConfig[]> {
    const errors: string[] = [];
    const lists = parseItems(isRecord(input) ? input.lists : undefined, 'lists', CUSTOMIZE_LIMITS.lists, parseList, errors);
    if (!isRecord(input)) errors.push('data must be an object.');
    return errors.length ? { ok: false, errors } : { ok: true, value: lists };
}

export function parseConfigData(input: unknown): Parsed<ConfigData> {
    if (!isRecord(input)) return { ok: false, errors: ['data must be an object.'] };
    const errors: string[] = [];
    const lists = parseItems(input.lists, 'lists', CUSTOMIZE_LIMITS.lists, parseList, errors);
    const guides = parseItems(input.guides, 'guides', CUSTOMIZE_LIMITS.guides, parseGuide, errors);
    const profile = parseCustomizeProfile(input.profile);
    if ('errors' in profile) errors.push(...profile.errors);
    let posterShape: PosterShape | undefined;
    if (input.posterShape !== undefined) {
        if (input.posterShape === 'poster' || input.posterShape === 'square' || input.posterShape === 'landscape') posterShape = input.posterShape;
        else errors.push('posterShape must be "poster", "square" or "landscape".');
    }
    if (errors.length || 'errors' in profile) return { ok: false, errors };
    return { ok: true, value: { lists, guides, profile: profile.value, ...(posterShape ? { posterShape } : {}) } };
}
