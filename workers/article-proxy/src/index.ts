import { validateTargetUrl } from './ssrf.js';

export interface Env {
	/** Comma-separated allowed origins (e.g. "https://demo.example.com,http://localhost:3161"). */
	ALLOWED_ORIGINS?: string;
	/** Optional max requests per minute per IP (default: 30). */
	RATE_LIMIT_PER_MIN?: string;
}

interface HtmlRewriterElement {
	remove(): void;
}

interface HtmlRewriterInstance {
	on(selector: string, handler: { element(el: HtmlRewriterElement): void }): HtmlRewriterInstance;
	transform(response: Response): Response;
}

declare const HTMLRewriter: (new () => HtmlRewriterInstance) | undefined;

const MAX_BYTES = 3 * 1024 * 1024; // ~3 MB
const MAX_REDIRECTS = 5;
const FETCH_TIMEOUT_MS = 12_000;
const USER_AGENT = 'AudioBriefingReader/1.0 (stateless-reader-proxy)';

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(ip: string, limitPerMin: number, now = Date.now()): boolean {
	if (rateBuckets.size > 2000) {
		for (const [key, bucket] of rateBuckets) {
			if (bucket.resetAt <= now) rateBuckets.delete(key);
		}
	}

	const existing = rateBuckets.get(ip);
	if (!existing || existing.resetAt <= now) {
		rateBuckets.set(ip, { count: 1, resetAt: now + 60_000 });
		return true;
	}

	if (existing.count >= limitPerMin) {
		return false;
	}
	existing.count += 1;
	return true;
}

export function resolveCorsOrigin(requestOrigin: string | null, allowedOriginsRaw?: string): string | null {
	if (!requestOrigin) return null;
	const configured = (allowedOriginsRaw ?? '')
		.split(',')
		.map((s) => s.trim())
		.filter(Boolean);

	if (configured.includes('*')) return '*';
	if (configured.includes(requestOrigin)) return requestOrigin;
	return null;
}

function buildCorsHeaders(corsOrigin: string | null): Headers {
	const headers = new Headers({
		Vary: 'Origin',
		'X-Content-Type-Options': 'nosniff',
	});
	if (corsOrigin) {
		headers.set('Access-Control-Allow-Origin', corsOrigin);
		headers.set('Access-Control-Allow-Methods', 'GET, OPTIONS');
		headers.set('Access-Control-Allow-Headers', 'Content-Type');
		headers.set('Access-Control-Max-Age', '86400');
	}
	return headers;
}

function jsonError(
	status: number,
	message: string,
	corsOrigin: string | null,
	extra?: Record<string, unknown>,
): Response {
	const headers = buildCorsHeaders(corsOrigin);
	headers.set('Content-Type', 'application/json; charset=utf-8');
	headers.set('Cache-Control', 'no-store');
	return new Response(JSON.stringify({ error: message, ...extra }), { status, headers });
}

function isAllowedContentType(contentType: string): boolean {
	const mime = contentType.split(';')[0]?.trim().toLowerCase() ?? '';
	return mime === 'text/html' || mime === 'application/xhtml+xml' || mime === 'text/plain';
}

function escapeHtml(text: string): string {
	return text
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;');
}

async function readLimitedText(response: Response, maxBytes: number): Promise<string | null> {
	if (!response.body) return '';
	const reader = response.body.getReader();
	const chunks: Uint8Array[] = [];
	let total = 0;

	try {
		while (true) {
			const { done, value } = await reader.read();
			if (done) break;
			if (!value) continue;
			total += value.byteLength;
			if (total > maxBytes) {
				await reader.cancel();
				return null;
			}
			chunks.push(value);
		}
	} finally {
		reader.releaseLock();
	}

	const combined = new Uint8Array(total);
	let offset = 0;
	for (const chunk of chunks) {
		combined.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return new TextDecoder('utf-8', { fatal: false }).decode(combined);
}

async function fetchWithSafeRedirects(startUrl: URL): Promise<{ response: Response; finalUrl: string } | { error: string; status: number; upstreamStatus?: number }> {
	let currentUrl = startUrl;

	for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
		const response = await fetch(currentUrl.toString(), {
			method: 'GET',
			redirect: 'manual',
			signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
			headers: {
				'User-Agent': USER_AGENT,
				Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.1',
				'Accept-Language': 'en-US,en;q=0.9',
			},
		});

		if (response.status >= 300 && response.status < 400) {
			const location = response.headers.get('location');
			if (!location) {
				return { error: 'Upstream redirect missing Location header.', status: 502 };
			}
			let nextRaw: string;
			try {
				nextRaw = new URL(location, currentUrl).toString();
			} catch {
				return { error: 'Invalid redirect URL.', status: 502 };
			}
			const check = validateTargetUrl(nextRaw);
			if (!check.ok) {
				return { error: check.reason, status: check.status };
			}
			currentUrl = check.url;
			continue;
		}

		if (!response.ok) {
			return {
				error: `Upstream returned HTTP ${response.status}.`,
				status: response.status === 401 || response.status === 403 || response.status === 429 ? response.status : 502,
				upstreamStatus: response.status,
			};
		}

		return { response, finalUrl: currentUrl.toString() };
	}

	return { error: 'Too many redirects.', status: 502 };
}

export default {
	async fetch(request: Request, env: Env): Promise<Response> {
		const requestOrigin = request.headers.get('Origin');
		const corsOrigin = resolveCorsOrigin(requestOrigin, env.ALLOWED_ORIGINS);

		if (requestOrigin && !corsOrigin) {
			return jsonError(403, 'Origin not allowed.', null);
		}

		if (request.method === 'OPTIONS') {
			return new Response(null, { status: 204, headers: buildCorsHeaders(corsOrigin) });
		}

		if (request.method !== 'GET') {
			return jsonError(405, 'Method not allowed.', corsOrigin);
		}

		const clientIp = request.headers.get('CF-Connecting-IP') ?? 'unknown';
		const limitPerMin = Math.max(1, Number.parseInt(env.RATE_LIMIT_PER_MIN ?? '30', 10) || 30);
		if (!checkRateLimit(clientIp, limitPerMin)) {
			return jsonError(429, 'Rate limit exceeded. Please try again shortly.', corsOrigin);
		}

		const reqUrl = new URL(request.url);
		const targetRaw = reqUrl.searchParams.get('url') ?? '';
		const validation = validateTargetUrl(targetRaw);
		if (!validation.ok) {
			return jsonError(validation.status, validation.reason, corsOrigin);
		}

		try {
			const fetched = await fetchWithSafeRedirects(validation.url);
			if ('error' in fetched) {
				return jsonError(fetched.status, fetched.error, corsOrigin, {
					upstreamStatus: fetched.upstreamStatus,
				});
			}

			const { response, finalUrl } = fetched;
			const contentType = response.headers.get('content-type') ?? 'text/html';
			if (!isAllowedContentType(contentType)) {
				return jsonError(415, 'Unsupported content type. Only HTML and plain text are supported.', corsOrigin);
			}

			const contentLength = Number.parseInt(response.headers.get('content-length') ?? '', 10);
			if (Number.isFinite(contentLength) && contentLength > MAX_BYTES) {
				return jsonError(413, 'Article exceeds 3 MB size limit.', corsOrigin);
			}

			const mime = contentType.split(';')[0]?.trim().toLowerCase() ?? 'text/html';
			let transformedResponse = response;
			if (mime !== 'text/plain' && typeof HTMLRewriter === 'function') {
				const rewriter = new HTMLRewriter();
				const strip = {
					element(el: HtmlRewriterElement) {
						el.remove();
					},
				};
				transformedResponse = rewriter
					.on('script', strip)
					.on('style', strip)
					.on('noscript', strip)
					.on('iframe', strip)
					.on('object', strip)
					.on('embed', strip)
					.transform(response);
			}

			const bodyText = await readLimitedText(transformedResponse, MAX_BYTES);
			if (bodyText === null) {
				return jsonError(413, 'Article exceeds 3 MB size limit.', corsOrigin);
			}

			const html =
				mime === 'text/plain'
					? `<!doctype html><html><body><article><pre>${escapeHtml(bodyText)}</pre></article></body></html>`
					: bodyText;

			const headers = buildCorsHeaders(corsOrigin);
			headers.set('Content-Type', 'application/json; charset=utf-8');
			headers.set('Cache-Control', 'no-store');

			return new Response(
				JSON.stringify({
					html,
					finalUrl,
					contentType: mime,
				}),
				{ status: 200, headers },
			);
		} catch (err) {
			const isTimeout = err instanceof Error && err.name === 'TimeoutError';
			return jsonError(
				isTimeout ? 504 : 502,
				isTimeout ? 'Upstream request timed out.' : 'Failed to fetch target article.',
				corsOrigin,
			);
		}
	},
};
