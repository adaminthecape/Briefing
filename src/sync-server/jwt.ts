import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export interface JwtPayload {
	sub: string;
	iat: number;
	exp: number;
	[key: string]: unknown;
}

const JWT_HEADER = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');

function encodeBase64Url(value: unknown): string {
	return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function decodeBase64Url<T>(segment: string): T | null {
	try {
		const raw = Buffer.from(segment, 'base64url').toString('utf8');
		return JSON.parse(raw) as T;
	} catch {
		return null;
	}
}

function signSegment(input: string, secret: string): string {
	return createHmac('sha256', secret).update(input).digest('base64url');
}

/**
 * Compares a user-supplied server key against the configured shared key in constant time.
 */
export function verifyServerKey(presented: string, expected: string): boolean {
	if (!presented || !expected) {
		return false;
	}
	const actualHash = createHash('sha256').update(presented).digest();
	const expectedHash = createHash('sha256').update(expected).digest();
	return timingSafeEqual(actualHash, expectedHash);
}

/**
 * Signs an HS256 JWT with `sub`, `iat`, and `exp` claims.
 */
export function signJwt(
	subject: string,
	secret: string,
	ttlSeconds: number,
	nowSeconds: number = Math.floor(Date.now() / 1000),
): string {
	const payload: JwtPayload = {
		sub: subject,
		iat: nowSeconds,
		exp: nowSeconds + ttlSeconds,
	};
	const body = encodeBase64Url(payload);
	const signingInput = `${JWT_HEADER}.${body}`;
	const signature = signSegment(signingInput, secret);
	return `${signingInput}.${signature}`;
}

/**
 * Verifies an HS256 JWT's signature and expiration, returning its payload or `null` if invalid.
 */
export function verifyJwt(
	token: string,
	secret: string,
	nowSeconds: number = Math.floor(Date.now() / 1000),
): JwtPayload | null {
	const parts = token.split('.');
	if (parts.length !== 3) {
		return null;
	}
	const [headerB64, payloadB64, signatureB64] = parts;
	if (!headerB64 || !payloadB64 || !signatureB64) {
		return null;
	}

	const header = decodeBase64Url<{ alg?: string; typ?: string }>(headerB64);
	if (!header || header.alg !== 'HS256' || header.typ !== 'JWT') {
		return null;
	}

	const expectedSig = signSegment(`${headerB64}.${payloadB64}`, secret);
	const actualBuf = Buffer.from(signatureB64);
	const expectedBuf = Buffer.from(expectedSig);
	if (actualBuf.length !== expectedBuf.length || !timingSafeEqual(actualBuf, expectedBuf)) {
		return null;
	}

	const payload = decodeBase64Url<JwtPayload>(payloadB64);
	if (!payload || typeof payload.sub !== 'string' || typeof payload.exp !== 'number') {
		return null;
	}
	if (payload.exp <= nowSeconds) {
		return null;
	}
	return payload;
}
