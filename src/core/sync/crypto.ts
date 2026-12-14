const IV_BYTES = 12;
const KEY_BYTES = 32;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export interface SyncKeyBundle {
	aesKey: CryptoKey;
	hmacKey: CryptoKey;
}

function getSubtle(): SubtleCrypto {
	const subtle = globalThis.crypto?.subtle;
	if (!subtle) {
		throw new Error('Web Crypto SubtleCrypto is not available in this environment.');
	}
	return subtle;
}

function toBase64(bytes: Uint8Array): string {
	let binary = '';
	for (let i = 0; i < bytes.length; i++) {
		binary += String.fromCharCode(bytes[i]);
	}
	return btoa(binary);
}

function fromBase64(base64: string): Uint8Array {
	const binary = atob(base64);
	const bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) {
		bytes[i] = binary.charCodeAt(i);
	}
	return bytes;
}

function toHex(bytes: Uint8Array): string {
	let hex = '';
	for (let i = 0; i < bytes.length; i++) {
		hex += bytes[i].toString(16).padStart(2, '0');
	}
	return hex;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
	const copy = new Uint8Array(bytes.byteLength);
	copy.set(bytes);
	return copy.buffer;
}

/**
 * Generates a random 256-bit workspace sync master key encoded as base64.
 */
export function generateSyncKeyBase64(): string {
	const raw = new Uint8Array(KEY_BYTES);
	globalThis.crypto.getRandomValues(raw);
	return toBase64(raw);
}

/**
 * Imports a base64-encoded 256-bit master key and derives separate AES-GCM and HMAC-SHA256 subkeys.
 */
export async function importSyncKey(base64Key: string): Promise<SyncKeyBundle> {
	const raw = fromBase64(base64Key.trim());
	if (raw.byteLength !== KEY_BYTES) {
		throw new Error(`Invalid sync key length: expected ${KEY_BYTES} bytes, got ${raw.byteLength}.`);
	}

	const subtle = getSubtle();
	const hkdfKey = await subtle.importKey('raw', toArrayBuffer(raw), 'HKDF', false, ['deriveKey']);
	const salt = new Uint8Array(0);

	const aesKey = await subtle.deriveKey(
		{
			name: 'HKDF',
			hash: 'SHA-256',
			salt,
			info: encoder.encode('prepbench-sync-aes-gcm-v1'),
		},
		hkdfKey,
		{ name: 'AES-GCM', length: 256 },
		false,
		['encrypt', 'decrypt'],
	);

	const hmacKey = await subtle.deriveKey(
		{
			name: 'HKDF',
			hash: 'SHA-256',
			salt,
			info: encoder.encode('prepbench-sync-blob-id-v1'),
		},
		hkdfKey,
		{ name: 'HMAC', hash: 'SHA-256', length: 256 },
		false,
		['sign'],
	);

	return { aesKey, hmacKey };
}

/**
 * Encrypts a UTF-8 plaintext string with AES-256-GCM and a fresh 12-byte IV.
 * Returns base64(iv || ciphertext+tag).
 */
export async function encryptSyncPayload(bundle: SyncKeyBundle, plaintext: string): Promise<string> {
	const subtle = getSubtle();
	const iv = new Uint8Array(IV_BYTES);
	globalThis.crypto.getRandomValues(iv);

	const ciphertext = await subtle.encrypt(
		{ name: 'AES-GCM', iv },
		bundle.aesKey,
		encoder.encode(plaintext),
	);

	const combined = new Uint8Array(IV_BYTES + ciphertext.byteLength);
	combined.set(iv, 0);
	combined.set(new Uint8Array(ciphertext), IV_BYTES);
	return toBase64(combined);
}

/**
 * Decrypts a base64(iv || ciphertext+tag) payload produced by `encryptSyncPayload`.
 */
export async function decryptSyncPayload(bundle: SyncKeyBundle, encoded: string): Promise<string> {
	const subtle = getSubtle();
	const combined = fromBase64(encoded);
	if (combined.byteLength <= IV_BYTES) {
		throw new Error('Encrypted sync payload is too short.');
	}

	const iv = combined.slice(0, IV_BYTES);
	const ciphertext = combined.slice(IV_BYTES);
	const plaintext = await subtle.decrypt({ name: 'AES-GCM', iv }, bundle.aesKey, ciphertext);
	return decoder.decode(plaintext);
}

/**
 * Produces a deterministic canonical string for a `FileSystemInterface` key.
 */
export function canonicalizeSyncKey(key: string): string {
	return key.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
}

/**
 * Derives an opaque, filesystem-safe 64-char hex blob ID using HMAC-SHA256.
 */
export async function deriveBlobId(bundle: SyncKeyBundle, key: string): Promise<string> {
	const subtle = getSubtle();
	const sig = await subtle.sign('HMAC', bundle.hmacKey, encoder.encode(canonicalizeSyncKey(key)));
	return toHex(new Uint8Array(sig));
}

/**
 * Computes a SHA-256 hex digest of a UTF-8 string.
 */
export async function sha256Hex(value: string): Promise<string> {
	const subtle = getSubtle();
	const digest = await subtle.digest('SHA-256', encoder.encode(value));
	return toHex(new Uint8Array(digest));
}
