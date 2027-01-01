/**
 * Saved Customize configurations in one SQLite file (CUSTOMIZE_DB).
 *
 * The id is in the install link and channel stream URLs carry provider
 * credentials, so it is 16 random bytes. The data (lists with their passwords,
 * guides, profile) is encrypted with AES-256-GCM under a key derived from
 * CONFIG_SECRET, with the id as associated data so a row cannot be moved to
 * another id. Passwords are kept as scrypt hashes.
 *
 * Nothing here opens the file until a function is called, and the routes call
 * none of them unless isCustomizeActive().
 */
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import Database from 'better-sqlite3';
import env from '../config/env';
import { makeLogger } from '../utils/logger';
import { ConfigData, emptyData } from './schema';

const log = makeLogger();

export const ID_PATTERN = /^[A-Za-z0-9_-]{22}$/;
const SESSION_TTL_MS = 12 * 3600 * 1000;
const SCRYPT = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const HASH_BYTES = 32;

let warned = false;

/** CUSTOMIZE_ENABLED with a CONFIG_SECRET of 16 characters or more; logs once why not. */
export function isCustomizeActive(): boolean {
    if (!env.CUSTOMIZE_ENABLED) return false;
    if (!env.CONFIG_SECRET || env.CONFIG_SECRET.length < 16) {
        if (!warned) log.error('[CUSTOMIZE] CUSTOMIZE_ENABLED is true but CONFIG_SECRET is missing or shorter than 16 characters; Customize stays off.');
        warned = true;
        return false;
    }
    return true;
}

function key(info: string): Buffer {
    if (!env.CONFIG_SECRET) throw new Error('CONFIG_SECRET is not set');
    return Buffer.from(crypto.hkdfSync('sha256', env.CONFIG_SECRET, Buffer.alloc(0), info, 32));
}

let db: Database.Database | null = null;
let dbPath: string | null = null;

function open(): Database.Database {
    if (db && dbPath === env.CUSTOMIZE_DB) return db;
    if (db) db.close();
    dbPath = env.CUSTOMIZE_DB;
    if (!env.WORKER) fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
    db = new Database(dbPath);
    db.exec(`
        CREATE TABLE IF NOT EXISTS configs (
            id TEXT PRIMARY KEY,
            name TEXT,
            pass_salt BLOB,
            pass_hash BLOB,
            data BLOB,
            created_at INTEGER,
            updated_at INTEGER
        );
    `);
    cache.clear();
    return db;
}

export function close() {
    db?.close();
    db = null;
    dbPath = null;
    cache.clear();
}

export function newId(): string {
    return crypto.randomBytes(16).toString('base64url');
}

function hashPassword(password: string, salt: Buffer): Promise<Buffer> {
    return new Promise((resolve, reject) => {
        crypto.scrypt(password, salt, HASH_BYTES, SCRYPT, (err, out) => (err ? reject(err) : resolve(out)));
    });
}

function encrypt(id: string, data: ConfigData): Buffer {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key('nexotv-customize'), iv);
    cipher.setAAD(Buffer.from(id));
    const body = Buffer.concat([cipher.update(JSON.stringify(data), 'utf8'), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), body]);
}

function decrypt(id: string, blob: Buffer): ConfigData {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key('nexotv-customize'), blob.subarray(0, 12));
    decipher.setAAD(Buffer.from(id));
    decipher.setAuthTag(blob.subarray(12, 28));
    const plain = Buffer.concat([decipher.update(blob.subarray(28)), decipher.final()]);
    return JSON.parse(plain.toString('utf8'));
}

export interface ConfigRecord {
    id: string;
    name: string;
    data: ConfigData;
    updatedAt: number;
}

/** Decrypted records by id, kept until updated_at changes. Callers must not change them. */
const cache = new Map<string, ConfigRecord>();

/** A strictly newer timestamp than the last one, so two writes in one millisecond still differ. */
function nextUpdatedAt(previous: number): number {
    return Math.max(Date.now(), previous + 1);
}

export async function createConfig(name: string, password: string): Promise<{ id: string; updatedAt: number }> {
    const d = open();
    const id = newId();
    const salt = crypto.randomBytes(16);
    const hash = await hashPassword(password, salt);
    const now = Date.now();
    d.prepare('INSERT INTO configs (id, name, pass_salt, pass_hash, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(id, name, salt, hash, encrypt(id, emptyData()), now, now);
    return { id, updatedAt: now };
}

let dummySalt: Buffer;

/** True when the id exists and the password is its own. Costs one scrypt either way. */
export async function checkPassword(id: string, password: string): Promise<boolean> {
    const row = ID_PATTERN.test(id)
        ? open().prepare('SELECT pass_salt, pass_hash FROM configs WHERE id = ?').get(id) as { pass_salt: Buffer; pass_hash: Buffer } | undefined
        : undefined;
    const hash = await hashPassword(password, row?.pass_salt ?? (dummySalt ??= crypto.randomBytes(16)));
    if (!row) return false;
    return row.pass_hash.length === hash.length && crypto.timingSafeEqual(row.pass_hash, hash);
}

export async function setPassword(id: string, password: string): Promise<void> {
    const salt = crypto.randomBytes(16);
    const hash = await hashPassword(password, salt);
    open().prepare('UPDATE configs SET pass_salt = ?, pass_hash = ? WHERE id = ?').run(salt, hash, id);
}

export function updatedAtOf(id: string): number | null {
    if (!ID_PATTERN.test(id)) return null;
    const row = open().prepare('SELECT updated_at FROM configs WHERE id = ?').get(id) as { updated_at: number } | undefined;
    return row ? row.updated_at : null;
}

/** The configuration, decrypted only when it changed since the last read. */
export function getConfig(id: string): ConfigRecord | null {
    if (!ID_PATTERN.test(id)) return null;
    const updatedAt = updatedAtOf(id);
    if (updatedAt === null) {
        cache.delete(id);
        return null;
    }
    const hit = cache.get(id);
    if (hit && hit.updatedAt === updatedAt) return hit;
    const row = open().prepare('SELECT name, data, updated_at FROM configs WHERE id = ?').get(id) as { name: string; data: Buffer; updated_at: number } | undefined;
    if (!row) return null;
    let data: ConfigData;
    try {
        data = decrypt(id, row.data);
    } catch (e: any) {
        log.error(`[CUSTOMIZE] Configuration data does not decrypt (CONFIG_SECRET changed?): ${e.message}`);
        return null;
    }
    const record = { id, name: row.name, data, updatedAt: row.updated_at };
    if (!env.WORKER) cache.set(id, record);
    return record;
}

/** Saves validated data; returns the new updated_at, or null when the id does not exist. */
export function updateConfig(id: string, name: string, data: ConfigData): number | null {
    const previous = updatedAtOf(id);
    if (previous === null) return null;
    const updatedAt = nextUpdatedAt(previous);
    open().prepare('UPDATE configs SET name = ?, data = ?, updated_at = ? WHERE id = ?').run(name, encrypt(id, data), updatedAt, id);
    return updatedAt;
}

function hmac(payload: string): Buffer {
    return crypto.createHmac('sha256', key('nexotv-customize-session')).update(payload).digest();
}

/**
 * The password salt of a configuration goes into the session MAC, so a password
 * change (new salt) ends every session opened with the old password.
 */
function passwordStamp(id: string): string | null {
    const row = open().prepare('SELECT pass_salt FROM configs WHERE id = ?').get(id) as { pass_salt: Buffer } | undefined;
    return row ? row.pass_salt.toString('base64url') : null;
}

/** `<id>.<expMs>.<hmac>`, valid for 12 hours or until the password changes. */
export function signSession(id: string, now = Date.now()): string {
    const exp = now + SESSION_TTL_MS;
    return `${id}.${exp}.${hmac(`${id}.${exp}.${passwordStamp(id) ?? ''}`).toString('base64url')}`;
}

/** The configuration id of a valid, unexpired session token, or null. */
export function verifySession(token: string, now = Date.now()): string | null {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [id, expText, mac] = parts;
    if (!ID_PATTERN.test(id) || !/^\d{1,15}$/.test(expText)) return null;
    const exp = Number(expText);
    if (exp <= now || exp > now + SESSION_TTL_MS) return null;
    const stamp = passwordStamp(id);
    if (stamp === null) return null;
    const want = hmac(`${id}.${expText}.${stamp}`);
    const given = Buffer.from(mac, 'base64url');
    if (given.length !== want.length || !crypto.timingSafeEqual(given, want)) return null;
    return id;
}
