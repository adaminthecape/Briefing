export interface UrlValidationResult {
	ok: true;
	url: URL;
}

export interface UrlValidationError {
	ok: false;
	reason: string;
	status: number;
}

const BLOCKED_HOSTNAMES = new Set([
	'localhost',
	'localhost.localdomain',
	'ip6-localhost',
	'ip6-loopback',
	'metadata.google.internal',
]);

const BLOCKED_SUFFIXES = ['.localhost', '.local', '.internal', '.localdomain'];

function parseIpv4(host: string): [number, number, number, number] | null {
	const parts = host.split('.');
	if (parts.length !== 4) return null;
	const octets: number[] = [];
	for (const part of parts) {
		if (!/^\d{1,3}$/.test(part)) return null;
		const n = Number(part);
		if (n < 0 || n > 255) return null;
		octets.push(n);
	}
	return [octets[0], octets[1], octets[2], octets[3]];
}

function isBlockedIpv4(octets: [number, number, number, number]): boolean {
	const [a, b] = octets;
	if (a === 0) return true; // 0.0.0.0/8
	if (a === 10) return true; // 10.0.0.0/8
	if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
	if (a === 127) return true; // 127.0.0.0/8 loopback
	if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / metadata
	if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
	if (a === 192 && b === 0) return true; // 192.0.0.0/24 & 192.0.2.0/24
	if (a === 192 && b === 168) return true; // 192.168.0.0/16
	if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15
	if (a >= 224) return true; // multicast & reserved
	return false;
}

function isBlockedIpv6(rawHost: string): boolean {
	const host = rawHost.replace(/^\[|\]$/g, '').toLowerCase();
	if (!host.includes(':')) return false;

	// Strip zone id if present
	const addr = host.split('%')[0];
	if (addr === '::' || addr === '::1' || addr === '0:0:0:0:0:0:0:1' || addr === '0:0:0:0:0:0:0:0') {
		return true;
	}

	// IPv4-mapped IPv6 (e.g., ::ffff:127.0.0.1 or ::ffff:7f00:1)
	if (addr.startsWith('::ffff:')) {
		const tail = addr.slice('::ffff:'.length);
		const mappedV4 = parseIpv4(tail);
		if (mappedV4) return isBlockedIpv4(mappedV4);
		const hexParts = tail.split(':');
		if (hexParts.length === 2) {
			const hi = Number.parseInt(hexParts[0], 16);
			const lo = Number.parseInt(hexParts[1], 16);
			if (!Number.isNaN(hi) && !Number.isNaN(lo)) {
				const octets: [number, number, number, number] = [
					(hi >> 8) & 0xff,
					hi & 0xff,
					(lo >> 8) & 0xff,
					lo & 0xff,
				];
				return isBlockedIpv4(octets);
			}
		}
		return true;
	}

	// Unique local (fc00::/7 -> fc00..fdff) & link-local (fe80::/10 -> fe80..febf)
	const firstSegment = addr.split(':')[0];
	if (firstSegment) {
		const firstWord = Number.parseInt(firstSegment, 16);
		if (!Number.isNaN(firstWord)) {
			if ((firstWord & 0xfe00) === 0xfc00) return true; // ULA
			if ((firstWord & 0xffc0) === 0xfe80) return true; // Link-local
			if ((firstWord & 0xff00) === 0xff00) return true; // Multicast
		}
	}

	return false;
}

export function isBlockedHostname(hostname: string): boolean {
	const host = hostname.trim().toLowerCase().replace(/\.$/, '');
	if (!host) return true;
	if (BLOCKED_HOSTNAMES.has(host)) return true;
	if (BLOCKED_SUFFIXES.some((suffix) => host.endsWith(suffix))) return true;

	// Reject bare integer or hex IP representations if not normalized
	if (/^\d+$/.test(host) || /^0x[0-9a-f]+$/i.test(host)) return true;

	const ipv4 = parseIpv4(host);
	if (ipv4) return isBlockedIpv4(ipv4);

	if (host.startsWith('[') || host.includes(':')) {
		return isBlockedIpv6(host);
	}

	return false;
}

/**
 * Validates that a user-supplied URL is a safe public http(s) target.
 */
export function validateTargetUrl(rawUrl: string): UrlValidationResult | UrlValidationError {
	const trimmed = rawUrl.trim();
	if (!trimmed) {
		return { ok: false, reason: 'Missing url parameter.', status: 400 };
	}
	if (trimmed.length > 2048) {
		return { ok: false, reason: 'URL exceeds maximum length.', status: 400 };
	}

	let parsed: URL;
	try {
		parsed = new URL(trimmed);
	} catch {
		return { ok: false, reason: 'Invalid URL format.', status: 400 };
	}

	if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
		return { ok: false, reason: 'Only http:// and https:// URLs are allowed.', status: 400 };
	}

	if (parsed.username || parsed.password) {
		return { ok: false, reason: 'URLs with embedded credentials are not allowed.', status: 400 };
	}

	if (isBlockedHostname(parsed.hostname)) {
		return { ok: false, reason: 'Target host is not permitted.', status: 403 };
	}

	return { ok: true, url: parsed };
}
