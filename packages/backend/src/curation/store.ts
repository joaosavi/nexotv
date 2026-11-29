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

/** Path of a logo to serve, or null. The name checks keep the path inside the profile folder. */
export function logoPath(name: string, file: string): string | null {
    if (!curationEnabled() || !isProfileName(name) || !isLogoFile(file)) return null;
    const p = path.join(logosDir(name), file);
    return fs.existsSync(p) ? p : null;
}
