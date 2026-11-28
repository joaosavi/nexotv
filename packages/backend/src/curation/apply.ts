import { Profile, normalizeName } from './schema';

/** A provider channel as the providers build it (only the fields curation reads or writes). */
export interface Channel {
    id: string;
    name: string;
    category?: string;
    logo?: string;
    attributes?: Record<string, string | undefined>;
    [key: string]: unknown;
}

export interface CurationReport {
    /** Provider channels shown after curation. */
    channels: number;
    hiddenChannels: number;
    renamedChannels: number;
    /** Rules that matched nothing in the current provider list, for the owner to fix. */
    unmatched: string[];
}

export interface CuratedList {
    channels: Channel[];
    genres: string[];
    report: CurationReport;
}

function groupOf(c: Channel): string {
    return String(c.category || c.attributes?.['group-title'] || '').trim();
}

/**
 * Applies a profile to the provider channels. Pure: the same input gives the same
 * output, and the input array and items are never changed.
 *
 * Genres come out as the profile's categories in the order written, then the
 * provider groups left as they are, in the provider's order. Channels follow the
 * genre order, keeping the provider order inside each genre.
 */
export function applyCuration(
    channels: Channel[],
    providerGroups: string[],
    profile: Profile,
    logoUrl: (logo: string) => string | undefined,
): CuratedList {
    const hideGroups = new Set(profile.hideGroups.map(normalizeName));
    const hideChannels = new Set(profile.hideChannels.map(normalizeName));
    const groupToCategory = new Map<string, string>();
    for (const cat of profile.categories) {
        for (const g of cat.groups) {
            const key = normalizeName(g);
            if (!groupToCategory.has(key)) groupToCategory.set(key, cat.name);
        }
    }
    const ruleBySource = new Map<string, Profile['channels'][number]>();
    for (const rule of profile.channels) {
        for (const s of rule.sources) {
            const key = normalizeName(s.match);
            if (!ruleBySource.has(key)) ruleBySource.set(key, rule);
        }
    }

    const used = new Set<string>();
    const out: Channel[] = [];
    let hidden = 0;
    let renamed = 0;

    for (const c of channels) {
        const group = groupOf(c);
        const nameKey = normalizeName(String(c.name ?? ''));
        const groupKey = normalizeName(group);
        if (hideGroups.has(groupKey)) {
            used.add(`hideGroups:${groupKey}`);
            hidden++;
            continue;
        }
        if (hideChannels.has(nameKey)) {
            used.add(`hideChannels:${nameKey}`);
            hidden++;
            continue;
        }
        const rule = ruleBySource.get(nameKey);
        if (rule) used.add(`source:${nameKey}`);
        const fromGroup = groupToCategory.get(groupKey);
        if (fromGroup !== undefined) used.add(`group:${groupKey}`);
        // A channel with no provider group keeps an empty category: it shows only under All Channels
        const category = rule?.category ?? fromGroup ?? (profile.otherGroups === 'keep' ? group : undefined);
        if (category === undefined || (category === '' && profile.otherGroups === 'hide')) {
            hidden++;
            continue;
        }
        const logo = rule?.logo ? logoUrl(rule.logo) : undefined;
        if (rule && rule.name !== c.name) renamed++;
        out.push({
            ...c,
            name: rule?.name ?? c.name,
            category,
            ...(logo ? { logo, curatedLogo: true } : {}),
            attributes: {
                ...c.attributes,
                'group-title': category,
                ...(logo ? { 'tvg-logo': logo } : {}),
            },
        });
    }

    const genres: string[] = [];
    const present = new Set(out.map(c => c.category as string).filter(Boolean));
    for (const cat of profile.categories) if (present.has(cat.name) && !genres.includes(cat.name)) genres.push(cat.name);
    for (const rule of profile.channels) {
        if (rule.category && present.has(rule.category) && !genres.includes(rule.category)) genres.push(rule.category);
    }
    for (const g of providerGroups) if (present.has(g) && !genres.includes(g)) genres.push(g);
    for (const c of out) if (c.category && !genres.includes(c.category as string)) genres.push(c.category as string);

    const rank = new Map(genres.map((g, i) => [g, i]));
    const rankOf = (c: Channel) => rank.get(c.category as string) ?? genres.length;
    const ordered = out
        .map((c, i) => ({ c, i }))
        .sort((a, b) => (rankOf(a.c) - rankOf(b.c)) || a.i - b.i)
        .map(x => x.c);

    const unmatched: string[] = [];
    for (const cat of profile.categories) {
        for (const g of cat.groups) if (!used.has(`group:${normalizeName(g)}`)) unmatched.push(`Category "${cat.name}": no group "${g}"`);
    }
    for (const rule of profile.channels) {
        for (const s of rule.sources) if (!used.has(`source:${normalizeName(s.match)}`)) unmatched.push(`Channel "${rule.name}": no channel "${s.match}"`);
    }
    for (const g of profile.hideGroups) if (!used.has(`hideGroups:${normalizeName(g)}`)) unmatched.push(`Hidden group "${g}" not found`);
    for (const n of profile.hideChannels) if (!used.has(`hideChannels:${normalizeName(n)}`)) unmatched.push(`Hidden channel "${n}" not found`);

    return {
        channels: ordered,
        genres,
        report: { channels: ordered.length, hiddenChannels: hidden, renamedChannels: renamed, unmatched },
    };
}
