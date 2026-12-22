import { describe, it, expect } from 'vitest';
import { parseProfile, normalizeName, isLogoFile, isProfileName, LIMITS } from '../../src/curation/schema';
import { applyCuration, Channel } from '../../src/curation/apply';

const ch = (id: string, name: string, group: string, logo = ''): Channel => ({
    id, name, category: group, logo, attributes: { 'group-title': group, 'tvg-logo': logo },
});

const CHANNELS: Channel[] = [
    ch('1', 'GLOBO SP HD', '⚡ GLOBOS / ULTRA'),
    ch('2', 'SBT HD', '⚡ ABERTOS / ULTRA'),
    ch('3', 'SporTV HD', '⚡ SPORTV / ULTRA'),
    ch('4', 'Movie 1', '⚡ CINE / ULTRA'),
    ch('5', 'Adulto 1', '⚡ ADULTOS / ULTRA'),
    ch('6', 'BAND HDTV', '⚡ ABERTOS / ULTRA', 'http://p/band.png'),
];
const GROUPS = ['⚡ GLOBOS / ULTRA', '⚡ ABERTOS / ULTRA', '⚡ SPORTV / ULTRA', '⚡ CINE / ULTRA', '⚡ ADULTOS / ULTRA'];

function profile(input: unknown) {
    const r = parseProfile(input);
    if ('errors' in r) throw new Error(r.errors.join(' '));
    return r.profile;
}

describe('normalizeName', () => {
    it('ignores case, accents and repeated spaces but keeps the plus sign', () => {
        expect(normalizeName('  Notícias   HD ')).toBe('noticias hd');
        expect(normalizeName('BAND HDTV+')).not.toBe(normalizeName('BAND HDTV'));
    });
});

describe('parseProfile', () => {
    it('fills defaults for an empty object', () => {
        expect(profile({})).toEqual({
            categories: [], otherGroups: 'keep', hideGroups: [], hideChannels: [], channels: [],
            mergeVariants: false, variantLabels: {}, keepSeparate: [], guides: [],
        });
    });

    it('lists every error instead of stopping at the first', () => {
        const r = parseProfile({
            categories: [{ name: '', groups: 'x' }, { name: 'A' }, { name: 'a' }],
            otherGroups: 'drop',
            channels: [{ name: 'Band', logo: '../etc/passwd', sources: [] }],
        });
        expect('errors' in r && r.errors).toEqual([
            'categories[0].name must be a non-empty text.',
            'categories[0].groups must be a list.',
            'Category "a" appears twice.',
            'otherGroups must be "keep" or "hide".',
            'channels[0].logo must be a .png or .webp file name (lowercase, no folders) or an http(s) URL.',
            'channels[0].sources needs at least one provider channel.',
        ]);
    });

    it('refuses a profile over the entry limit', () => {
        const r = parseProfile({ hideChannels: Array.from({ length: LIMITS.entries + 1 }, (_, i) => `c${i}`) });
        expect('errors' in r && r.errors[0]).toContain(`limit is ${LIMITS.entries}`);
    });

    it('rejects anything that is not an object', () => {
        expect(parseProfile([])).toEqual({ ok: false, errors: ['The profile must be a JSON object.'] });
    });
});

describe('names for files and profiles', () => {
    it('accepts only flat lowercase names', () => {
        expect(isProfileName('casa-1')).toBe(true);
        for (const bad of ['', 'Casa', '../x', 'a/b', '-x', 'a'.repeat(41)]) expect(isProfileName(bad)).toBe(false);
        expect(isLogoFile('band.png')).toBe(true);
        expect(isLogoFile('band.webp')).toBe(true);
        for (const bad of ['band.svg', 'Band.png', '../band.png', 'a/b.png', '.png', 'band..png']) expect(isLogoFile(bad)).toBe(false);
    });
});

describe('applyCuration', () => {
    const opts = { idPrefix: 'abc12345', logoUrl: (f: string) => `https://host/curation/p/logos/${f}` };

    it('puts categories first in the written order, then the other groups in provider order', () => {
        const p = profile({
            categories: [
                { name: 'Esportes', groups: ['⚡ SPORTV / ULTRA'] },
                { name: 'Abertos', groups: ['⚡ globos / ultra', '⚡ ABERTOS / ULTRA'] },
            ],
            hideGroups: ['⚡ ADULTOS / ULTRA'],
        });
        const r = applyCuration(CHANNELS, GROUPS, p, opts);
        expect(r.genres).toEqual(['Esportes', 'Abertos', '⚡ CINE / ULTRA']);
        expect(r.channels.map(c => [c.name, c.category])).toEqual([
            ['SporTV HD', 'Esportes'], ['GLOBO SP HD', 'Abertos'], ['SBT HD', 'Abertos'], ['BAND HDTV', 'Abertos'], ['Movie 1', '⚡ CINE / ULTRA'],
        ]);
        expect(r.report).toEqual({ channels: 5, hiddenChannels: 1, renamedChannels: 0, mergedChannels: 0, mergedSources: 0, merges: [], unmatched: [] });
    });

    it('renames a channel, moves it, gives it a logo, and leaves the input untouched', () => {
        const before = JSON.stringify(CHANNELS);
        const p = profile({ channels: [{ name: 'Band', category: 'Abertos', logo: 'band.png', sources: [{ match: 'band hdtv' }] }] });
        const band = applyCuration(CHANNELS, GROUPS, p, opts).channels.find(c => c.id === '6')!;
        expect(band).toMatchObject({ name: 'Band', category: 'Abertos', logo: 'https://host/curation/p/logos/band.png', curatedLogo: true });
        expect(band.attributes).toMatchObject({ 'group-title': 'Abertos', 'tvg-logo': 'https://host/curation/p/logos/band.png' });
        expect(JSON.stringify(CHANNELS)).toBe(before);
    });

    it('hides the groups no category takes when otherGroups is hide', () => {
        const p = profile({ otherGroups: 'hide', categories: [{ name: 'Esportes', groups: ['⚡ SPORTV / ULTRA'] }] });
        const r = applyCuration(CHANNELS, GROUPS, p, opts);
        expect(r.channels.map(c => c.name)).toEqual(['SporTV HD']);
        expect(r.report.hiddenChannels).toBe(5);
    });

    it('keeps a channel without a provider group under All Channels only', () => {
        const loose: Channel = { id: '9', name: 'Loose', attributes: {} };
        const keep = applyCuration([...CHANNELS, loose], GROUPS, profile({}), opts);
        expect(keep.channels.map(c => c.name)).toContain('Loose');
        expect(keep.genres).not.toContain('');
        const hide = applyCuration([loose], GROUPS, profile({ otherGroups: 'hide' }), opts);
        expect(hide.channels).toEqual([]);
    });

    it('reports the rules that matched nothing', () => {
        const p = profile({
            categories: [{ name: 'X', groups: ['Nope'] }],
            hideChannels: ['Ghost'],
            channels: [{ name: 'Y', sources: [{ match: 'Missing' }] }],
        });
        expect(applyCuration(CHANNELS, GROUPS, p, opts).report.unmatched).toEqual([
            'Category "X": no group "Nope"',
            'Channel "Y": no channel "Missing"',
            'Hidden channel "Ghost" not found',
        ]);
    });
});

describe('splitVariant', () => {
    it('reads the quality marker at the end of a normalized name', async () => {
        const { splitVariant } = await import('../../src/curation/schema');
        expect(splitVariant('band hdtv uhd')).toEqual(['band hdtv', 'UHD']);
        expect(splitVariant('band hdtv+')).toEqual(['band hdtv', 'ALT']);
        expect(splitVariant('globo sp hd+')).toEqual(['globo sp', 'HD+']);
        expect(splitVariant('sportv 4k')).toEqual(['sportv', '4K']);
        expect(splitVariant('futura ( alter )')).toEqual(['futura', 'ALT']);
        expect(splitVariant('telecine premium fhd h265')).toEqual(['telecine premium', 'H265']);
        expect(splitVariant('hd')).toEqual(['hd', 'NONE']);
        expect(splitVariant('cnn brasil')).toEqual(['cnn brasil', 'NONE']);
    });
});

describe('merged channels', () => {
    const opts = { idPrefix: 'abc12345', logoUrl: (f: string) => `https://host/logos/${f}` };
    const v = (id: string, name: string, group: string, extra: Partial<Channel> = {}): Channel =>
        ({ id, name, category: group, url: `http://p/${id}`, attributes: { 'group-title': group }, ...extra });
    const LIST: Channel[] = [
        v('1', 'BAND HDTV', 'Abertos', { attributes: { 'group-title': 'Abertos', 'tvg-id': 'band.br' } }),
        v('2', 'GLOBO SP HD', 'Globos'),
        v('3', 'BAND HDTV+', 'Abertos', { userAgent: 'UA/1' }),
        v('4', 'GLOBO SP UHD', 'Globos'),
        v('5', 'BAND HDTV UHD', 'Abertos'),
        v('6', 'GLOBO SP HD+', 'Globos'),
        v('7', 'Sportynet', 'Esportes'),
        v('8', 'Sportynet+', 'Esportes'),
        v('9', 'GLOBO SP HD', 'Other group'),
    ];

    it('turns a rule with several sources into one channel with labelled streams in rule order', () => {
        const p = profile({ channels: [{ name: 'Band', logo: 'band.png', sources: [
            { match: 'BAND HDTV UHD', label: 'Full HD (HEVC)' }, { match: 'BAND HDTV', label: 'HD' }, { match: 'BAND HDTV+' },
        ] }] });
        const r = applyCuration(LIST, ['Abertos', 'Globos', 'Esportes', 'Other group'], p, opts);
        const band = r.channels.find(c => c.name === 'Band')!;
        expect(band.id).toBe('cuabc12345_band');
        expect(band.variants).toEqual([
            { url: 'http://p/5', label: 'Full HD (HEVC)' },
            { url: 'http://p/1', label: 'HD' },
            { url: 'http://p/3', label: 'Option 3', userAgent: 'UA/1' },
        ]);
        expect(band.attributes).toMatchObject({ 'tvg-id': 'band.br', 'tvg-logo': 'https://host/logos/band.png' });
        expect(r.channels.filter(c => String(c.name).startsWith('BAND'))).toEqual([]);
        expect(r.report).toMatchObject({ mergedChannels: 1, mergedSources: 3, merges: ['Band: BAND HDTV UHD, BAND HDTV, BAND HDTV+'] });
        expect(r.channels[0].name).toBe('Band');
    });

    it('merges quality variants of one group automatically, with the labels from the profile', () => {
        const p = profile({ mergeVariants: true, variantLabels: { UHD: 'Full HD' }, keepSeparate: ['Sportynet+'] });
        const r = applyCuration(LIST, ['Abertos', 'Globos', 'Esportes', 'Other group'], p, opts);
        const globo = r.channels.find(c => c.id === 'cuabc12345_globo-sp')!;
        expect(globo.name).toBe('GLOBO SP');
        expect((globo.variants as Array<{ label: string }>).map(x => x.label)).toEqual(['Full HD', 'HD+', 'HD']);
        expect(r.channels.find(c => c.name === 'BAND HDTV')!.variants).toHaveLength(3);
        // keepSeparate and a lone channel in another group stay as the provider sent them
        expect(r.channels.filter(c => c.name === 'Sportynet' || c.name === 'Sportynet+').map(c => c.id)).toEqual(['7', '8']);
        expect(r.channels.find(c => c.id === '9')!.name).toBe('GLOBO SP HD');
        expect(r.report.mergedChannels).toBe(2);
    });

    it('puts the best quality first, so Watch live opens it', () => {
        const names = ['Channel SD', 'Channel HD', 'Channel', 'Channel HD+', 'Channel FHD', 'Channel UHD', 'Channel 4K', 'Channel ( Alter )', 'Channel H265'];
        const list = names.map((n, i) => v(String(i + 1), n, 'A'));
        const [canal] = applyCuration(list, ['A'], profile({ mergeVariants: true }), opts).channels;
        expect((canal.variants as Array<{ label: string }>).map(x => x.label)).toEqual(['4K', 'UHD', 'FHD', 'H265', 'HD+', 'HD', 'Default', 'ALT', 'SD']);
    });

    it('keeps the order of a channel merged by hand', () => {
        const list = [v('1', 'Channel HD', 'A'), v('2', 'Channel UHD', 'A')];
        const p = profile({ channels: [{ name: 'Channel', sources: [{ match: 'Channel HD' }, { match: 'Channel UHD' }] }] });
        const [canal] = applyCuration(list, ['A'], p, opts).channels;
        expect((canal.variants as Array<{ url: string }>).map(x => x.url)).toEqual(['http://p/1', 'http://p/2']);
    });

    it('gives two merges with the same name different ids', () => {
        const list = [v('1', 'Channel HD', 'A'), v('2', 'Channel UHD', 'A'), v('3', 'Channel HD', 'B'), v('4', 'Channel UHD', 'B')];
        const ids = applyCuration(list, ['A', 'B'], profile({ mergeVariants: true }), opts).channels.map(c => c.id);
        expect(ids[0]).toBe('cuabc12345_channel');
        expect(ids[1]).toMatch(/^cuabc12345_channel-[0-9a-f]{6}$/);
    });

    it('rejects a label for a marker that does not exist', () => {
        const r = parseProfile({ variantLabels: { ULTRA: 'x' } });
        expect('errors' in r && r.errors[0]).toContain('variantLabels.ULTRA is not a marker');
    });
});

describe('profile order and extra guides', () => {
    const opts = { idPrefix: 'abc12345', logoUrl: (f: string) => `https://host/logos/${f}` };
    const v = (id: string, name: string, group: string, tvgId?: string): Channel =>
        ({ id, name, category: group, url: `http://p/${id}`, attributes: { 'group-title': group, ...(tvgId ? { 'tvg-id': tvgId } : {}) } });
    // Provider order puts the event channels before the league channels
    const LIST: Channel[] = [
        v('1', 'Prime Video', 'VIVO'),
        v('2', 'HBO MAX HD', 'PPV'),
        v('3', 'SporTV HD', 'SPORTV', 'SporTV HD'),
        v('4', 'PREMIERE 2 HD', 'PREMIERE'),
        v('5', 'PREMIERE 2 UHD', 'PREMIERE'),
        v('6', 'Channel without a rule', 'PPV'),
    ];
    const GROUPS = ['VIVO', 'PPV', 'SPORTV', 'PREMIERE'];

    it('lists channels with a rule in the order the profile writes them, then the rest in provider order', () => {
        const p = profile({
            categories: [{ name: 'Futebol', groups: ['PPV'] }],
            channels: [
                { name: 'Premiere 2', category: 'Futebol', sources: [{ match: 'PREMIERE 2 UHD' }, { match: 'PREMIERE 2 HD' }] },
                { name: 'SporTV', category: 'Futebol', sources: [{ match: 'SporTV HD' }] },
                { name: 'HBO Max', category: 'Futebol', sources: [{ match: 'HBO MAX HD' }] },
                { name: 'Prime Video', category: 'Futebol', sources: [{ match: 'Prime Video' }] },
            ],
        });
        const r = applyCuration(LIST, GROUPS, p, opts);
        expect(r.channels.map(c => c.name)).toEqual(['Premiere 2', 'SporTV', 'HBO Max', 'Prime Video', 'Channel without a rule']);
    });

    it('keeps the provider order inside a group for rules that only change the logo', () => {
        // The same names sit in two groups in opposite order; one rule per name cannot follow both orders
        const list = [v('1', 'Movie A', 'CINE'), v('2', 'Movie B', 'CINE'), v('3', 'Movie B', '24H'), v('4', 'Movie A', '24H')];
        const p = profile({
            channels: [
                { name: 'Movie B', logo: 'https://host/b.png', sources: [{ match: 'Movie B' }] },
                { name: 'Movie A', logo: 'https://host/a.png', sources: [{ match: 'Movie A' }] },
            ],
        });
        const r = applyCuration(list, ['CINE', '24H'], p, opts);
        expect(r.channels.map(c => `${c.category}/${c.name}`)).toEqual(['CINE/Movie A', 'CINE/Movie B', '24H/Movie B', '24H/Movie A']);
        expect(r.channels.every(c => c.curatedLogo)).toBe(true);
    });

    it('places a channel in the profile order when the rule renames it, even only the case; a guide-only rule keeps the provider position', () => {
        const list = [v('1', 'First', 'G'), v('2', 'GLOBO', 'G'), v('3', 'Third', 'G'), v('4', 'Fourth', 'G')];
        const p = profile({
            channels: [
                { name: 'Globo', sources: [{ match: 'GLOBO' }] },
                { name: 'Fourth', guide: 'fourth.br', sources: [{ match: 'Fourth' }] },
            ],
        });
        const r = applyCuration(list, ['G'], p, opts);
        // The case-only rename leads the group; the guide-only rule keeps the provider position, like a logo-only one
        expect(r.channels.map(c => c.name)).toEqual(['Globo', 'First', 'Third', 'Fourth']);
        expect(r.report.renamedChannels).toBe(1);
    });

    it('does not count outer spaces or a BOM in the provider name as a rename', () => {
        const list = [v('1', 'First', 'G'), v('2', '﻿Globo ', 'G')];
        const p = profile({ channels: [{ name: 'Globo', logo: 'https://host/g.png', sources: [{ match: 'Globo' }] }] });
        const r = applyCuration(list, ['G'], p, opts);
        expect(r.channels.map(c => c.name)).toEqual(['First', 'Globo']);
        expect(r.report.renamedChannels).toBe(0);
    });

    it('points a channel at another guide id, alone or merged, and keeps the provider id otherwise', () => {
        const p = profile({
            channels: [
                { name: 'Premiere 2', guide: 'Premiere.2.br', sources: [{ match: 'PREMIERE 2 UHD' }, { match: 'PREMIERE 2 HD' }] },
                { name: 'HBO Max', guide: 'HBO.Max.br', sources: [{ match: 'HBO MAX HD' }] },
                { name: 'SporTV', sources: [{ match: 'SporTV HD' }] },
            ],
        });
        const byName = new Map(applyCuration(LIST, GROUPS, p, opts).channels.map(c => [c.name, c]));
        expect(byName.get('Premiere 2')!.attributes!['tvg-id']).toBe('Premiere.2.br');
        expect(byName.get('HBO Max')!.attributes!['tvg-id']).toBe('HBO.Max.br');
        expect(byName.get('SporTV')!.attributes!['tvg-id']).toBe('SporTV HD');
    });

    it('accepts up to three guide URLs and refuses anything else', () => {
        expect(profile({ guides: ['https://epg.example/br.xml.gz'], channels: [{ name: 'A', guide: 'A.br', sources: [{ match: 'A' }] }] }))
            .toMatchObject({ guides: ['https://epg.example/br.xml.gz'], channels: [{ guide: 'A.br' }] });
        const r = parseProfile({ guides: ['file:///etc/passwd', 'https://a/1', 'https://a/2', 'https://a/3'] });
        expect('errors' in r && r.errors).toEqual([
            'guides[0] must be an http(s) URL.',
            'guides has 4 URLs; the limit is 3.',
        ]);
        const bad = parseProfile({ guides: 'https://a/1', channels: [{ name: 'A', guide: '', sources: [{ match: 'A' }] }] });
        expect('errors' in bad && bad.errors).toEqual(['channels[0].guide must be a non-empty text.', 'guides must be a list.']);
    });
});

describe('sources of one list', () => {
    const opts = { idPrefix: 'abc12345', logoUrl: (f: string) => f };
    const fromList = (id: string, name: string, list: string): Channel => ({ ...ch(id, name, 'Abertos'), list, url: `http://${list}/${id}` });

    it('takes the channel of the list a source names, and the name in any list without one', () => {
        const channels = [fromList('a1', 'BAND HD', 'a'), fromList('b1', 'BAND HD', 'b'), fromList('b2', 'GLOBO HD', 'b')];
        const p = profile({
            channels: [
                { name: 'Band', sources: [{ match: 'BAND HD', list: 'b', label: 'From B' }] },
                { name: 'Globo', sources: [{ match: 'GLOBO HD' }] },
            ],
            hideChannels: [],
        });
        const r = applyCuration(channels, ['Abertos'], p, opts);
        const band = r.channels.filter(c => c.name === 'Band');
        expect(band.map(c => c.id)).toEqual(['b1']);
        expect(r.channels.find(c => c.id === 'a1')?.name).toBe('BAND HD');
        expect(r.channels.find(c => c.id === 'b2')?.name).toBe('Globo');
        expect(r.report.unmatched).toEqual([]);
    });

    it('reports a source whose list has no such channel', () => {
        const p = profile({ channels: [{ name: 'Band', sources: [{ match: 'BAND HD', list: 'c' }] }] });
        const r = applyCuration([fromList('a1', 'BAND HD', 'a')], ['Abertos'], p, opts);
        expect(r.report.unmatched).toEqual(['Channel "Band": no channel "BAND HD" in list c']);
    });
});

describe('group logos', () => {
    const opts = { idPrefix: 'abc12345', logoUrl: (f: string) => `https://host/logos/${f}` };
    const ev = (id: string, name: string, group: string): Channel =>
        ({ id, name, category: group, url: `http://p/${id}`, logo: 'http://p/generic.png', attributes: { 'group-title': group, 'tvg-logo': 'http://p/generic.png' } });
    // The provider names each channel of an event group after the day's game, so tomorrow's names differ
    const TODAY = [ev('1', '(01) ⏰ 15:00 • Everton x Liverpool •', 'EVENTOS'), ev('2', '(02)', 'EVENTOS'), ev('3', 'BAND HD', 'Abertos')];
    const TOMORROW = [ev('1', '(01) ⏰ 16:00 • Roma x Monza •', 'EVENTOS'), ev('2', '(02) ⏰ 18:30 • Coritiba x Flamengo •', 'EVENTOS'), ev('3', 'BAND HD', 'Abertos')];
    const p = () => profile({ groupLogos: [{ group: 'eventos', logo: 'eventos.png' }] });

    it('gives every channel of the group the logo, whatever the day names it', () => {
        for (const list of [TODAY, TOMORROW]) {
            const r = applyCuration(list, ['EVENTOS', 'Abertos'], p(), opts);
            const [a, b, band] = r.channels;
            for (const c of [a, b]) {
                expect(c).toMatchObject({ logo: 'https://host/logos/eventos.png', curatedLogo: true });
                expect(c.attributes?.['tvg-logo']).toBe('https://host/logos/eventos.png');
            }
            expect(band).toMatchObject({ logo: 'http://p/generic.png' });
            expect(band.curatedLogo).toBeUndefined();
            expect(r.report.unmatched).toEqual([]);
        }
    });

    it('leaves the logo of a channel rule first', () => {
        const q = profile({
            groupLogos: [{ group: 'EVENTOS', logo: 'eventos.png' }],
            channels: [{ name: '(02)', logo: 'dois.png', sources: [{ match: '(02)' }] }],
        });
        const r = applyCuration(TODAY, ['EVENTOS', 'Abertos'], q, opts);
        expect(r.channels.find(c => c.id === '2')!.logo).toBe('https://host/logos/dois.png');
        expect(r.channels.find(c => c.id === '1')!.logo).toBe('https://host/logos/eventos.png');
    });

    it('logos a merged channel without a logo of its own', () => {
        const list = [ev('1', 'NFL 01 HD', 'NFL'), ev('2', 'NFL 01 FHD', 'NFL')];
        const auto = applyCuration(list, ['NFL'], profile({ mergeVariants: true, groupLogos: [{ group: 'NFL', logo: 'nfl.png' }] }), opts);
        expect(auto.channels).toHaveLength(1);
        expect(auto.channels[0]).toMatchObject({ logo: 'https://host/logos/nfl.png', curatedLogo: true });
        const byRule = applyCuration(list, ['NFL'], profile({
            groupLogos: [{ group: 'NFL', logo: 'nfl.png' }],
            channels: [{ name: 'NFL 01', sources: [{ match: 'NFL 01 FHD' }, { match: 'NFL 01 HD' }] }],
        }), opts);
        expect(byRule.channels[0]).toMatchObject({ name: 'NFL 01', logo: 'https://host/logos/nfl.png', curatedLogo: true });
    });

    it('reports a group logo whose group is gone, and not one whose group the profile hides', () => {
        const q = profile({ groupLogos: [{ group: 'PPV NBA', logo: 'nba.png' }] });
        expect(applyCuration(TODAY, ['EVENTOS', 'Abertos'], q, opts).report.unmatched).toEqual(['Group logo "PPV NBA": no group']);
        const hidden = profile({ hideGroups: ['EVENTOS'], hideChannels: ['BAND HD'], groupLogos: [{ group: 'EVENTOS', logo: 'e.png' }, { group: 'Abertos', logo: 'a.png' }] });
        expect(applyCuration(TODAY, ['EVENTOS', 'Abertos'], hidden, opts).report.unmatched).toEqual([]);
    });

    it('applies a profile saved before groupLogos existed', () => {
        // What the parser of 3.5.1 stored: no groupLogos key at all
        const saved = JSON.parse(JSON.stringify(profile({ channels: [{ name: 'Band', logo: 'band.png', sources: [{ match: 'BAND HD' }] }] })));
        delete saved.groupLogos;
        const r = applyCuration(TODAY, ['EVENTOS', 'Abertos'], saved, opts);
        expect(r.channels.map(c => c.logo)).toEqual(['http://p/generic.png', 'http://p/generic.png', 'https://host/logos/band.png']);
        expect(profile({})).not.toHaveProperty('groupLogos');
    });

    it('rejects a bad logo, a group twice and counts each entry', () => {
        const r = parseProfile({ groupLogos: [{ group: 'A', logo: '../x.png' }, { group: 'B', logo: 'b.png' }, { group: 'b', logo: 'c.png' }, { logo: 'd.png' }] });
        expect('errors' in r && r.errors).toEqual([
            'groupLogos[0].logo must be a .png or .webp file name (lowercase, no folders) or an http(s) URL.',
            'groupLogos[3].group must be a non-empty text.',
            'groupLogos: group "b" appears twice.',
        ]);
        const full = parseProfile({
            hideChannels: Array.from({ length: LIMITS.entries }, (_, i) => `c${i}`),
            groupLogos: [{ group: 'A', logo: 'a.png' }],
        });
        expect('errors' in full && full.errors[0]).toContain(`limit is ${LIMITS.entries}`);
    });
});
