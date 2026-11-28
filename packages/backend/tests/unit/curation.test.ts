import { describe, it, expect } from 'vitest';
import { parseProfile, normalizeName, isLogoFile, isProfileName, LIMITS } from '../../src/curation/schema';
import { applyCuration, Channel } from '../../src/curation/apply';
import { sniffImage } from '../../src/curation/store';

const ch = (id: string, name: string, group: string, logo = ''): Channel => ({
    id, name, category: group, logo, attributes: { 'group-title': group, 'tvg-logo': logo },
});

const CHANNELS: Channel[] = [
    ch('1', 'GLOBO SP HD', '⚡ GLOBOS / ULTRA'),
    ch('2', 'SBT HD', '⚡ ABERTOS / ULTRA'),
    ch('3', 'SporTV HD', '⚡ SPORTV / ULTRA'),
    ch('4', 'Filme 1', '⚡ CINE / ULTRA'),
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
        expect(profile({})).toEqual({ categories: [], otherGroups: 'keep', hideGroups: [], hideChannels: [], channels: [] });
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

    it('recognises PNG and WebP by their first bytes', () => {
        expect(sniffImage(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toBe('image/png');
        expect(sniffImage(Buffer.from('RIFF0000WEBPVP8 '))).toBe('image/webp');
        expect(sniffImage(Buffer.from('<svg onload=alert(1)>'))).toBeNull();
    });
});

describe('applyCuration', () => {
    const logo = (f: string) => `https://host/curation/p/logos/${f}`;

    it('puts categories first in the written order, then the other groups in provider order', () => {
        const p = profile({
            categories: [
                { name: 'Esportes', groups: ['⚡ SPORTV / ULTRA'] },
                { name: 'Abertos', groups: ['⚡ globos / ultra', '⚡ ABERTOS / ULTRA'] },
            ],
            hideGroups: ['⚡ ADULTOS / ULTRA'],
        });
        const r = applyCuration(CHANNELS, GROUPS, p, logo);
        expect(r.genres).toEqual(['Esportes', 'Abertos', '⚡ CINE / ULTRA']);
        expect(r.channels.map(c => [c.name, c.category])).toEqual([
            ['SporTV HD', 'Esportes'], ['GLOBO SP HD', 'Abertos'], ['SBT HD', 'Abertos'], ['BAND HDTV', 'Abertos'], ['Filme 1', '⚡ CINE / ULTRA'],
        ]);
        expect(r.report).toEqual({ channels: 5, hiddenChannels: 1, renamedChannels: 0, unmatched: [] });
    });

    it('renames a channel, moves it, gives it a logo, and leaves the input untouched', () => {
        const before = JSON.stringify(CHANNELS);
        const p = profile({ channels: [{ name: 'Band', category: 'Abertos', logo: 'band.png', sources: [{ match: 'band hdtv' }] }] });
        const band = applyCuration(CHANNELS, GROUPS, p, logo).channels.find(c => c.id === '6')!;
        expect(band).toMatchObject({ name: 'Band', category: 'Abertos', logo: 'https://host/curation/p/logos/band.png', curatedLogo: true });
        expect(band.attributes).toMatchObject({ 'group-title': 'Abertos', 'tvg-logo': 'https://host/curation/p/logos/band.png' });
        expect(JSON.stringify(CHANNELS)).toBe(before);
    });

    it('hides the groups no category takes when otherGroups is hide', () => {
        const p = profile({ otherGroups: 'hide', categories: [{ name: 'Esportes', groups: ['⚡ SPORTV / ULTRA'] }] });
        const r = applyCuration(CHANNELS, GROUPS, p, logo);
        expect(r.channels.map(c => c.name)).toEqual(['SporTV HD']);
        expect(r.report.hiddenChannels).toBe(5);
    });

    it('keeps a channel without a provider group under All Channels only', () => {
        const loose: Channel = { id: '9', name: 'Loose', attributes: {} };
        const keep = applyCuration([...CHANNELS, loose], GROUPS, profile({}), logo);
        expect(keep.channels.map(c => c.name)).toContain('Loose');
        expect(keep.genres).not.toContain('');
        const hide = applyCuration([loose], GROUPS, profile({ otherGroups: 'hide' }), logo);
        expect(hide.channels).toEqual([]);
    });

    it('reports the rules that matched nothing', () => {
        const p = profile({
            categories: [{ name: 'X', groups: ['Nope'] }],
            hideChannels: ['Ghost'],
            channels: [{ name: 'Y', sources: [{ match: 'Missing' }] }],
        });
        expect(applyCuration(CHANNELS, GROUPS, p, logo).report.unmatched).toEqual([
            'Category "X": no group "Nope"',
            'Channel "Y": no channel "Missing"',
            'Hidden channel "Ghost" not found',
        ]);
    });
});
