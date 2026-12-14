import DOMPurify from 'dompurify';
import { extractReadableArticle, type ExtractedArticle } from '../../core/briefing/extract.js';
import type { ArticleExtractor, FetchedPage } from '../../core/ports.js';
import { AppError } from '../../core/utils/errors.js';

export class ArticleFetchError extends AppError {
	readonly status?: number;
	readonly upstreamStatus?: number;

	constructor(message: string, status?: number, upstreamStatus?: number) {
		super(message, status === 401 || status === 403 || status === 429 ? 'invalid' : 'failed');
		this.name = 'ArticleFetchError';
		this.status = status;
		this.upstreamStatus = upstreamStatus;
	}

	get isSiteBlocked(): boolean {
		const code = this.upstreamStatus ?? this.status;
		return code === 401 || code === 403 || code === 429;
	}
}

function readEnvProxyUrl(): string {
	const meta = import.meta as { env?: Record<string, string | undefined> };
	return meta.env?.VITE_ARTICLE_PROXY_URL?.trim() ?? '';
}

/**
 * Browser ArticleExtractor that fetches HTML through the stateless Cloudflare Worker
 * proxy (no cookies, no storage) and falls back to same-origin fetch when applicable.
 */
export class BrowserArticleExtractor implements ArticleExtractor {
	private readonly proxyUrl: string;

	constructor(proxyUrl = readEnvProxyUrl()) {
		this.proxyUrl = proxyUrl.replace(/\/+$/, '');
	}

	async fetchPage(url: string, signal?: AbortSignal): Promise<FetchedPage> {
		let parsed: URL;
		try {
			parsed = new URL(url);
		} catch {
			throw new ArticleFetchError('Please enter a valid http:// or https:// URL.', 400);
		}

		if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
			throw new ArticleFetchError('Only http:// and https:// URLs are supported.', 400);
		}

		const isSameOrigin =
			typeof window !== 'undefined' && window.location?.origin === parsed.origin;

		if (!this.proxyUrl && !isSameOrigin) {
			throw new ArticleFetchError(
				'Web article proxy is not configured (VITE_ARTICLE_PROXY_URL). Paste the article text directly in the text box.',
				403,
			);
		}

		const endpoint = this.proxyUrl
			? `${this.proxyUrl}/?url=${encodeURIComponent(parsed.toString())}`
			: parsed.toString();

		const response = await fetch(endpoint, {
			method: 'GET',
			signal,
			headers: { Accept: 'application/json, text/html;q=0.9' },
		});

		if (!response.ok) {
			let errorMessage = `Failed to fetch article (HTTP ${response.status}).`;
			let upstreamStatus: number | undefined;
			try {
				const body = (await response.json()) as { error?: string; upstreamStatus?: number };
				if (body.error) errorMessage = body.error;
				upstreamStatus = body.upstreamStatus;
			} catch {
				// Ignore non-JSON error bodies
			}
			throw new ArticleFetchError(errorMessage, response.status, upstreamStatus);
		}

		const contentType = response.headers.get('content-type') ?? '';
		if (contentType.includes('application/json')) {
			const payload = (await response.json()) as Partial<FetchedPage>;
			if (typeof payload.html !== 'string') {
				throw new ArticleFetchError('Proxy returned an invalid response.', 502);
			}
			return {
				html: payload.html,
				finalUrl: payload.finalUrl || parsed.toString(),
				contentType: payload.contentType,
			};
		}

		const html = await response.text();
		return {
			html,
			finalUrl: response.url || parsed.toString(),
			contentType,
		};
	}
}

/**
 * Parses and sanitizes a fetched HTML page in the browser/WebView DOM using
 * Mozilla Readability and DOMPurify.
 */
export function extractArticleInDom(page: FetchedPage): ExtractedArticle {
	const parser = new DOMParser();
	const doc = parser.parseFromString(page.html, 'text/html');

	// Set base href so Readability resolves relative links against the final URL
	if (page.finalUrl && doc.head) {
		const base = doc.createElement('base');
		base.href = page.finalUrl;
		doc.head.prepend(base);
	}

	return extractReadableArticle(doc, (html) => DOMPurify.sanitize(html));
}
