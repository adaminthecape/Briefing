import DOMPurify from 'dompurify';
import { parseHTML } from 'linkedom';
import { extractReadableArticle, type ExtractedArticle } from '../../core/briefing/extract.js';
import type { ArticleExtractor, FetchedPage } from '../../core/ports.js';
import { AppError } from '../../core/utils/errors.js';

const MAX_BYTES = 3 * 1024 * 1024;
const USER_AGENT = 'AudioBriefingReader/1.0 (local-desktop-fetch)';

/**
 * Direct Node.js ArticleExtractor with zero proxy.
 */
export class NodeArticleExtractor implements ArticleExtractor {
	async fetchPage(url: string, signal?: AbortSignal): Promise<FetchedPage> {
		let parsed: URL;
		try {
			parsed = new URL(url);
		} catch {
			throw new AppError('Invalid article URL.', 'invalid');
		}
		if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
			throw new AppError('Only http:// and https:// URLs are supported.', 'invalid');
		}

		const response = await fetch(parsed.toString(), {
			method: 'GET',
			signal: signal ?? AbortSignal.timeout(15_000),
			headers: {
				'User-Agent': USER_AGENT,
				Accept: 'text/html,application/xhtml+xml,text/plain;q=0.9',
			},
		});

		if (!response.ok) {
			throw new AppError(`Upstream returned HTTP ${response.status}.`, 'failed');
		}

		const contentType = response.headers.get('content-type') ?? 'text/html';
		const text = await response.text();
		if (Buffer.byteLength(text, 'utf8') > MAX_BYTES) {
			throw new AppError('Article exceeds 3 MB size limit.', 'invalid');
		}

		const mime = contentType.split(';')[0]?.trim().toLowerCase() ?? 'text/html';
		const html =
			mime === 'text/plain'
				? `<!doctype html><html><body><article><pre>${text.replace(/</g, '&lt;')}</pre></article></body></html>`
				: text;

		return {
			html,
			finalUrl: response.url || parsed.toString(),
			contentType: mime,
		};
	}
}

/**
 * Parses and sanitizes a fetched HTML page in Node.js using linkedom,
 * Mozilla Readability, and DOMPurify.
 */
export function extractArticleInNode(page: FetchedPage): ExtractedArticle {
	const { window, document } = parseHTML(page.html);
	if (page.finalUrl && document.head) {
		const base = document.createElement('base');
		base.setAttribute('href', page.finalUrl);
		document.head.prepend(base);
	}
	const purify = DOMPurify(window as unknown as Parameters<typeof DOMPurify>[0]);
	return extractReadableArticle(document as unknown as Document, (html) => purify.sanitize(html));
}
