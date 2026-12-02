import crypto from 'crypto';
import { ChannelRule, Profile, VARIANT_ORDER, VariantToken, normalizeName, splitVariant } from './schema';

/** A provider channel as the providers build it (only the fields curation reads or writes). */
export interface Channel {
    id: string;
    name: string;
    category?: string;
    logo?: string;
    url?: string;
    urls?: string[];
    userAgent?: string;
    referrer?: string;
    attributes?: Record<string, string | undefined>;
    /** List id, on the channels of a Customize configuration. */
    list?: string;
    [key: string]: unknown;
}

/** One stream of a merged channel. */
export interface Variant {
    url: string;
    label: string;
    userAgent?: string;
    referrer?: string;
}

export interface CurationReport {
    /** Channels shown after curation, merged ones counted once. */
    channels: number;
    hiddenChannels: number;
    renamedChannels: number;
    /** Channels made of several provider channels, and how many provider channels went into them. */
    mergedChannels: number;
    mergedSources: number;
    /** "Name: source, source", one line per merged channel (first 200). */
    merges: string[];
    /** Rules that matched nothing in the current provider list, for the owner to fix. */
    unmatched: string[];
}

export interface CuratedList {
    channels: Channel[];
    genres: string[];
    report: CurationReport;
}

export interface CurationOptions {
    /** Prefix of this install's channel ids; merged channels get `cu<idPrefix>_<slug>`. */
    idPrefix: string;
    /** Absolute URL for a logo file name, or undefined when it cannot be built. */
    logoUrl: (logo: string) => string | undefined;
}

const MAX_MERGE_LINES = 200;

function groupOf(c: Channel): string {
    return String(c.category || c.attributes?.['group-title'] || '').trim();
}

function slug(value: string): string {
    return normalizeName(value).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'channel';
}

function shortHash(value: string): string {
    return crypto.createHash('sha1').update(value).digest('hex').slice(0, 6);
}

/** The streams one provider channel brings: its urls, or its single url. */
function urlsOf(c: Channel): string[] {
    if (Array.isArray(c.urls) && c.urls.length) return c.urls;
    return c.url ? [c.url] : [];
}

/** Display name of an automatic merge: the first variant's name without its marker, case kept. */
function baseDisplayName(name: string, base: string): string {
    const words = name.trim().split(/\s+/);
    const want = base.split(' ').length;
    return words.slice(0, want).join(' ') || name;
}

/**
 * Applies a profile to the provider channels. Pure: the same input gives the same
 * output, and the input array and items are never changed.
 *
 * Genres come out as the profile's categories in the order written, then the
 * provider groups left as they are, in the provider's order. Channels follow the
 * genre order. Inside a genre, channels with a rule come first in the order the
 * rules are written, and the others keep the provider order.
 *
 * A channel rule with several sources, and each set of quality variants when
 * mergeVariants is on, becomes one channel with a stable id derived from its
 * name, so favourites survive provider URL or id changes.
 */
export function applyCuration(
    channels: Channel[],
    providerGroups: string[],
    profile: Profile,
    options: CurationOptions,
): CuratedList {
    const { idPrefix, logoUrl } = options;
    const hideGroups = new Set(profile.hideGroups.map(normalizeName));
    const hideChannels = new Set(profile.hideChannels.map(normalizeName));
    const keepSeparate = new Set(profile.keepSeparate.map(normalizeName));
    // A profile saved before groupLogos existed has no such field
    const groupLogoList = profile.groupLogos ?? [];
    const groupLogos = new Map(groupLogoList.map(g => [normalizeName(g.group), g.logo]));
    const groupToCategory = new Map<string, string>();
    for (const cat of profile.categories) {
        for (const g of cat.groups) {
            const key = normalizeName(g);
            if (!groupToCategory.has(key)) groupToCategory.set(key, cat.name);
        }
    }
    // A source with a list matches that list's channel only; one without, the name in any list
    const sourceKey = (name: string, list?: string) => (list ? `${list}\u0000${name}` : name);
    const ruleBySource = new Map<string, { rule: ChannelRule; index: number }>();
    const ruleIndex = new Map<ChannelRule, number>(profile.channels.map((r, i) => [r, i]));
    for (const rule of profile.channels) {
        rule.sources.forEach((s, index) => {
            const key = sourceKey(normalizeName(s.match), s.list);
            if (!ruleBySource.has(key)) ruleBySource.set(key, { rule, index });
        });
    }

    const used = new Set<string>();
    let hidden = 0;
    let renamed = 0;

    // Slots keep the provider position of each output channel; a merge sits where its first source was
    // `rule` is the index of the channel rule, so curated channels keep the order the profile writes
    interface Slot { pos: number; category: string; rule?: number; channel?: Channel; merge?: Merge }
    // logo is the rule's, groupLogo the profile's logo for the provider group of the first member
    interface Merge { name: string; category: string; logo?: string; groupLogo?: string; guide?: string; id: string; members: Array<{ c: Channel; label: string; order: number }> }
    const slots: Slot[] = [];
    const ruleMerges = new Map<ChannelRule, Merge>();
    const autoMerges = new Map<string, { slot: Slot; members: Array<{ c: Channel; token: VariantToken; base: string }> }>();
    const usedIds = new Set<string>();

    const mergeId = (name: string, salt: string) => {
        let id = `cu${idPrefix}_${slug(name)}`;
        if (usedIds.has(id)) id = `${id}-${shortHash(salt)}`;
        usedIds.add(id);
        return id;
    };
    const resolveLogo = (logo?: string) => (logo ? logoUrl(logo) : undefined);
    const withLogo = (c: Channel, logo: string | undefined): Channel =>
        (logo ? { ...c, logo, curatedLogo: true, attributes: { ...c.attributes, 'tvg-logo': logo } } : c);

    channels.forEach((c, pos) => {
        const group = groupOf(c);
        const nameKey = normalizeName(String(c.name ?? ''));
        const groupKey = normalizeName(group);
        // The group is there even when the profile hides it or its channels
        const groupLogo = groupLogos.get(groupKey);
        if (groupLogo !== undefined) used.add(`groupLogo:${groupKey}`);
        if (hideGroups.has(groupKey)) {
            used.add(`hideGroups:${groupKey}`);
            hidden++;
            return;
        }
        if (hideChannels.has(nameKey)) {
            used.add(`hideChannels:${nameKey}`);
            hidden++;
            return;
        }
        const listKey = c.list ? sourceKey(nameKey, c.list) : undefined;
        const viaList = listKey ? ruleBySource.get(listKey) : undefined;
        const hit = viaList ?? ruleBySource.get(nameKey);
        if (hit) used.add(`source:${viaList ? listKey : nameKey}`);
        const fromGroup = groupToCategory.get(groupKey);
        if (fromGroup !== undefined) used.add(`group:${groupKey}`);
        // A channel with no provider group keeps an empty category: it shows only under All Channels
        const category = hit?.rule.category ?? fromGroup ?? (profile.otherGroups === 'keep' ? group : undefined);
        if (category === undefined || (category === '' && profile.otherGroups === 'hide')) {
            hidden++;
            return;
        }

        if (hit && hit.rule.sources.length > 1) {
            let merge = ruleMerges.get(hit.rule);
            if (!merge) {
                merge = { name: hit.rule.name, category, logo: hit.rule.logo, groupLogo, guide: hit.rule.guide, id: mergeId(hit.rule.name, `rule:${hit.rule.name}`), members: [] };
                ruleMerges.set(hit.rule, merge);
                slots.push({ pos, category, rule: ruleIndex.get(hit.rule), merge });
            }
            merge.members.push({ c, label: hit.rule.sources[hit.index].label ?? '', order: hit.index });
            return;
        }

        if (hit) {
            const rule = hit.rule;
            const logo = resolveLogo(rule.logo) ?? resolveLogo(groupLogo);
            // The profile parser trims names, so a provider name with outer spaces or a BOM is not a rename
            const renames = rule.name !== String(c.name ?? '').trim();
            if (renames) renamed++;
            slots.push({
                // A rule that keeps the name and sets no category only changes the logo or guide: the channel keeps its
                // provider position, since one rule per name cannot follow two groups that list the same names in
                // different orders. A rule that renames (case included) or moves the channel places it in the
                // profile's order, and so does a rule with several sources, which builds a new channel.
                pos, category, rule: rule.category || renames ? ruleIndex.get(rule) : undefined, channel: {
                    ...c,
                    name: rule.name,
                    category,
                    ...(logo ? { logo, curatedLogo: true } : {}),
                    ...(rule.guide ? { profileGuide: true, providerGuideId: c.attributes?.['tvg-id'] } : {}),
                    attributes: {
                        ...c.attributes,
                        'group-title': category,
                        ...(logo ? { 'tvg-logo': logo } : {}),
                        ...(rule.guide ? { 'tvg-id': rule.guide } : {}),
                    },
                },
            });
            return;
        }

        if (profile.mergeVariants && !keepSeparate.has(nameKey)) {
            const [base, token] = splitVariant(nameKey);
            const key = `${groupKey}\u0000${base}`;
            const existing = autoMerges.get(key);
            if (existing) {
                existing.members.push({ c, token, base });
                return;
            }
            const slot: Slot = { pos, category, channel: withLogo({ ...c, category, attributes: { ...c.attributes, 'group-title': category } }, resolveLogo(groupLogo)) };
            autoMerges.set(key, { slot, members: [{ c, token, base }] });
            slots.push(slot);
            return;
        }

        slots.push({ pos, category, channel: withLogo({ ...c, category, attributes: { ...c.attributes, 'group-title': category } }, resolveLogo(groupLogo)) });
    });

    // Variant sets with a single member stay the plain channel already in their slot
    for (const [key, set] of autoMerges) {
        if (set.members.length < 2) continue;
        const first = set.members[0];
        const name = baseDisplayName(String(first.c.name), first.base);
        set.slot.channel = undefined;
        set.slot.merge = {
            name,
            category: set.slot.category,
            // Every member comes from the same provider group: the key starts with it
            groupLogo: groupLogos.get(normalizeName(groupOf(first.c))),
            id: mergeId(name, key),
            // Best quality first; the provider's order breaks ties
            members: [...set.members]
                .sort((a, b) => VARIANT_ORDER.indexOf(a.token) - VARIANT_ORDER.indexOf(b.token))
                .map((m, order) => ({ c: m.c, label: profile.variantLabels[m.token] ?? (m.token === 'NONE' ? 'Default' : m.token), order })),
        };
    }

    const merges: string[] = [];
    let mergedChannels = 0;
    let mergedSources = 0;
    const out: Array<{ pos: number; rule?: number; c: Channel }> = [];
    for (const slot of slots) {
        if (slot.channel) {
            out.push({ pos: slot.pos, rule: slot.rule, c: slot.channel });
            continue;
        }
        const m = slot.merge!;
        const members = [...m.members].sort((a, b) => a.order - b.order);
        const variants: Variant[] = [];
        for (const { c, label } of members) {
            for (const url of urlsOf(c)) {
                variants.push({
                    url,
                    label: label || `Option ${variants.length + 1}`,
                    ...(c.userAgent ? { userAgent: c.userAgent } : {}),
                    ...(c.referrer ? { referrer: c.referrer } : {}),
                });
            }
        }
        const lead = members[0].c;
        const curated = resolveLogo(m.logo) ?? resolveLogo(m.groupLogo);
        const logo = curated ?? members.map(x => x.c.attributes?.['tvg-logo'] || x.c.logo).find(Boolean);
        const providerTvgId = members.map(x => x.c.attributes?.['tvg-id']).find(Boolean);
        const tvgId = m.guide ?? providerTvgId;
        mergedChannels++;
        mergedSources += members.length;
        if (merges.length < MAX_MERGE_LINES) merges.push(`${m.name}: ${members.map(x => x.c.name).join(', ')}`);
        out.push({
            pos: slot.pos,
            rule: slot.rule,
            c: {
                id: m.id,
                name: m.name,
                type: 'tv',
                category: m.category,
                url: variants[0]?.url,
                urls: variants.map(v => v.url),
                variants,
                ...(logo ? { logo } : {}),
                ...((m.logo || curated) && logo ? { curatedLogo: true } : {}),
                ...(m.guide ? { profileGuide: true, providerGuideId: providerTvgId } : {}),
                attributes: {
                    ...lead.attributes,
                    'group-title': m.category,
                    'tvg-logo': logo,
                    'tvg-id': tvgId,
                },
            },
        });
    }

    const genres: string[] = [];
    const present = new Set(out.map(x => x.c.category as string).filter(Boolean));
    for (const cat of profile.categories) if (present.has(cat.name) && !genres.includes(cat.name)) genres.push(cat.name);
    for (const rule of profile.channels) {
        if (rule.category && present.has(rule.category) && !genres.includes(rule.category)) genres.push(rule.category);
    }
    for (const g of providerGroups) if (present.has(g) && !genres.includes(g)) genres.push(g);
    for (const x of out) if (x.c.category && !genres.includes(x.c.category as string)) genres.push(x.c.category as string);

    const rank = new Map(genres.map((g, i) => [g, i]));
    const rankOf = (c: Channel) => rank.get(c.category as string) ?? genres.length;
    // Inside a genre: channels with a rule first, in the profile's order, then the rest in the provider's
    const ruleOrder = (x: { rule?: number }) => x.rule ?? Number.MAX_SAFE_INTEGER;
    const ordered = out
        .sort((a, b) => (rankOf(a.c) - rankOf(b.c)) || (ruleOrder(a) - ruleOrder(b)) || a.pos - b.pos)
        .map(x => x.c);

    const unmatched: string[] = [];
    for (const cat of profile.categories) {
        for (const g of cat.groups) if (!used.has(`group:${normalizeName(g)}`)) unmatched.push(`Category "${cat.name}": no group "${g}"`);
    }
    for (const rule of profile.channels) {
        for (const s of rule.sources) if (!used.has(`source:${sourceKey(normalizeName(s.match), s.list)}`)) unmatched.push(`Channel "${rule.name}": no channel "${s.match}"${s.list ? ` in list ${s.list}` : ''}`);
    }
    for (const g of profile.hideGroups) if (!used.has(`hideGroups:${normalizeName(g)}`)) unmatched.push(`Hidden group "${g}" not found`);
    for (const n of profile.hideChannels) if (!used.has(`hideChannels:${normalizeName(n)}`)) unmatched.push(`Hidden channel "${n}" not found`);
    for (const g of groupLogoList) if (!used.has(`groupLogo:${normalizeName(g.group)}`)) unmatched.push(`Group logo "${g.group}": no group`);

    return {
        channels: ordered,
        genres,
        report: { channels: ordered.length, hiddenChannels: hidden, renamedChannels: renamed, mergedChannels, mergedSources, merges, unmatched },
    };
}
