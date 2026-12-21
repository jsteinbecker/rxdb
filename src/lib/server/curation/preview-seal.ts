/**
 * Tamper-proof, expiring envelopes for data the server hands to the browser to
 * hold (e.g. a reinterpret preview kept in sessionStorage) and later accepts back.
 *
 * The body is base64url JSON, signed with HMAC-SHA256 under a key made fresh for
 * each server process: a restart simply expires every outstanding envelope.
 *
 * @module
 */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const KEY = randomBytes(32);

const sign = (body: string) => createHmac('sha256', KEY).update(body).digest('base64url');

/** Seals `value` so that {@link unseal} returns it until `ttlMs` has passed. */
export function seal(value: unknown, ttlMs: number, now = Date.now()): string {
	const body = Buffer.from(JSON.stringify({ exp: now + ttlMs, value })).toString('base64url');
	return `${body}.${sign(body)}`;
}

/** The sealed value, or null when the envelope is forged, altered or expired. */
export function unseal<T>(sealed: string, now = Date.now()): T | null {
	const dot = sealed.lastIndexOf('.');
	if (dot < 1) return null;
	const body = sealed.slice(0, dot);
	const given = Buffer.from(sealed.slice(dot + 1));
	const expected = Buffer.from(sign(body));
	if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
	try {
		const { exp, value } = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
		return typeof exp === 'number' && exp > now ? (value as T) : null;
	} catch {
		return null;
	}
}
