import fs from 'fs';
import path from 'path';
import env from '../config/env';
import { makeLogger } from '../utils/logger';
import { LIMITS, Profile, isLogoFile, isProfileName, parseProfile } from './schema';

const log = makeLogger();

/**
 * Profiles on disk: CURATION_DIR/<name>/profile.json and CURATION_DIR/<name>/logos/.
 * Nothing here runs unless CURATION_DIR is set.
 */

export function curationEnabled(): boolean {
    return !!env.CURATION_DIR;
}

function root(): string {
    if (!env.CURATION_DIR) throw new Error('CURATION_DIR is not set');
    return path.resolve(env.CURATION_DIR);
}

function profileDir(name: string): string {
    if (!isProfileName(name)) throw new Error('Invalid profile name');
    return path.join(root(), name);
}

function profileFile(name: string) {
    return path.join(profileDir(name), 'profile.json');
}

export function logosDir(name: string) {
    return path.join(profileDir(name), 'logos');
}

interface Cached { mtimeMs: number; size: number; profile: Profile }
const cache = new Map<string, Cached>();
/** Why the file on disk is not the profile in use, per profile; empty when they match. */
const problems = new Map<string, string>();

export function profileProblem(name: string): string | null {
    return problems.get(name) ?? null;
}

/** `?v=<mtime>` for a logo file, so a replaced logo is not served from a client cache. */
export function logoVersion(name: string, file: string): string {
    try {
        return `?v=${Math.floor(fs.statSync(path.join(logosDir(name), file)).mtimeMs)}`;
    } catch {
        return '';
    }
}

/**
 * The profile for an installation, re-read when the file changes. A file that
 * stops parsing keeps the last good version in memory and logs why.
 */
export function loadProfile(name: string): Profile | null {
    if (!curationEnabled() || !isProfileName(name)) return null;
    let stat: fs.Stats;
    try {
        stat = fs.statSync(profileFile(name));
    } catch {
        if (cache.has(name)) problems.set(name, 'profile.json is missing; the last version read is still in use.');
        return cache.get(name)?.profile ?? null;
    }
    const hit = cache.get(name);
    if (hit && hit.mtimeMs === stat.mtimeMs && hit.size === stat.size) return hit.profile;
    if (stat.size > LIMITS.profileBytes) {
        log.warn(`[CURATION] ${name}: profile.json is ${stat.size} bytes, over the ${LIMITS.profileBytes} limit`);
        problems.set(name, `profile.json is over ${LIMITS.profileBytes / 1024} KB.`);
        return hit?.profile ?? null;
    }
    try {
        const parsed = parseProfile(JSON.parse(fs.readFileSync(profileFile(name), 'utf8')));
        if ('errors' in parsed) {
            log.warn(`[CURATION] ${name}: profile.json rejected: ${parsed.errors.slice(0, 5).join(' ')}`);
            problems.set(name, `profile.json has errors: ${parsed.errors.slice(0, 5).join(' ')}`);
            return hit?.profile ?? null;
        }
        problems.delete(name);
        cache.set(name, { mtimeMs: stat.mtimeMs, size: stat.size, profile: parsed.profile });
        return parsed.profile;
    } catch (e: any) {
        log.warn(`[CURATION] ${name}: profile.json unreadable: ${e.message}`);
        problems.set(name, `profile.json is not valid JSON: ${e.message}`);
        return hit?.profile ?? null;
    }
}

export interface ProfileSummary { name: string; updatedAt: string; channels: number; categories: number }

export function listProfiles(): ProfileSummary[] {
    let names: string[];
    try {
        names = fs.readdirSync(root()).filter(isProfileName).sort();
    } catch {
        return [];
    }
    const out: ProfileSummary[] = [];
    for (const name of names) {
        try {
            const stat = fs.statSync(profileFile(name));
            const profile = loadProfile(name);
            out.push({
                name,
                updatedAt: stat.mtime.toISOString(),
                channels: profile?.channels.length ?? 0,
                categories: profile?.categories.length ?? 0,
            });
        } catch {
            // A folder without profile.json is not a profile
        }
    }
    return out;
}

/** The raw JSON as saved, for the editor. */
export function readProfileJson(name: string): unknown | null {
    try {
        return JSON.parse(fs.readFileSync(profileFile(name), 'utf8'));
    } catch {
        return null;
    }
}

/** Validates and writes atomically (temp file plus rename), so a reader never sees half a file. */
export function saveProfile(name: string, input: unknown): { ok: true } | { ok: false; errors: string[] } {
    const parsed = parseProfile(input);
    if ('errors' in parsed) return parsed;
    const body = JSON.stringify(parsed.profile, null, 2) + '\n';
    if (Buffer.byteLength(body) > LIMITS.profileBytes) {
        return { ok: false, errors: [`The profile is over ${LIMITS.profileBytes / 1024} KB.`] };
    }
    fs.mkdirSync(profileDir(name), { recursive: true });
    const tmp = `${profileFile(name)}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, body);
    fs.renameSync(tmp, profileFile(name));
    cache.delete(name);
    return { ok: true };
}

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Content type from the file's first bytes, or null when it is neither PNG nor WebP. */
export function sniffImage(buf: Buffer): 'image/png' | 'image/webp' | null {
    if (buf.length >= 8 && buf.subarray(0, 8).equals(PNG)) return 'image/png';
    if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
    return null;
}

export function listLogos(name: string): string[] {
    try {
        return fs.readdirSync(logosDir(name)).filter(isLogoFile).sort();
    } catch {
        return [];
    }
}

export function saveLogo(name: string, file: string, buf: Buffer): { ok: true } | { ok: false; error: string } {
    if (!isLogoFile(file)) return { ok: false, error: 'Use a lowercase .png or .webp file name.' };
    if (buf.length > LIMITS.logoBytes) return { ok: false, error: `The image is over ${LIMITS.logoBytes / 1024} KB.` };
    const type = sniffImage(buf);
    if (!type || !file.endsWith(type === 'image/png' ? '.png' : '.webp')) {
        return { ok: false, error: 'The file is not a PNG or WebP image matching its extension.' };
    }
    const existing = listLogos(name);
    if (!existing.includes(file) && existing.length >= LIMITS.logosPerProfile) {
        return { ok: false, error: `The profile already has ${LIMITS.logosPerProfile} logos.` };
    }
    fs.mkdirSync(logosDir(name), { recursive: true });
    const target = path.join(logosDir(name), file);
    const tmp = `${target}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, buf);
    fs.renameSync(tmp, target);
    return { ok: true };
}

export function deleteLogo(name: string, file: string): boolean {
    if (!isLogoFile(file)) return false;
    try {
        fs.unlinkSync(path.join(logosDir(name), file));
        return true;
    } catch {
        return false;
    }
}

/** Path of a logo to serve, or null. The name checks keep the path inside the profile folder. */
export function logoPath(name: string, file: string): string | null {
    if (!curationEnabled() || !isProfileName(name) || !isLogoFile(file)) return null;
    const p = path.join(logosDir(name), file);
    return fs.existsSync(p) ? p : null;
}
