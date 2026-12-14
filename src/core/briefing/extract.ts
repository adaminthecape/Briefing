import { Readability } from '@mozilla/readability';
import { splitIntoSections } from './chunker.js';
import type { ArticleSection } from './schema.js';

export interface ExtractedArticle {
	title: string;
	byline?: string;
	siteName?: string;
	excerpt?: string;
	rawText: string;
	wordCount: number;
	sections: ArticleSection[];
}

const HEADING_TAGS = new Set(['H1', 'H2', 'H3', 'H4']);
const BLOCK_TAGS = new Set(['P', 'LI', 'BLOCKQUOTE', 'PRE', 'TR', 'DT', 'DD']);

function normalizeWhitespace(text: string): string {
	return text.replace(/\s+/g, ' ').trim();
}

function collectBlocksFromElement(root: Element, out: string[]): void {
	for (const child of Array.from(root.children)) {
		const tag = child.tagName?.toUpperCase() ?? '';
		if (HEADING_TAGS.has(tag)) {
			const text = normalizeWhitespace(child.textContent ?? '');
			if (text) {
				out.push(`# ${text}`);
			}
			continue;
		}
		if (tag === 'PRE') {
			const text = (child.textContent ?? '').trim();
			if (text) {
				out.push(text);
			}
			continue;
		}
		if (BLOCK_TAGS.has(tag)) {
			const text = normalizeWhitespace(child.textContent ?? '');
			if (text) {
				out.push(tag === 'LI' ? `- ${text}` : text);
			}
			continue;
		}
		if (child.children.length > 0) {
			collectBlocksFromElement(child, out);
		} else {
			const text = normalizeWhitespace(child.textContent ?? '');
			if (text) {
				out.push(text);
			}
		}
	}
}

function htmlToStructuredText(doc: Document, html: string): string {
	const container = doc.createElement('div');
	container.innerHTML = html;
	const blocks: string[] = [];
	collectBlocksFromElement(container, blocks);
	if (blocks.length > 0) {
		return blocks.join('\n\n');
	}
	return normalizeWhitespace(container.textContent ?? '');
}

/**
 * Runs Mozilla Readability on a parsed DOM Document and converts the result
 * into structured briefing sections.
 */
export function extractReadableArticle(
	doc: Document,
	sanitizeHtml?: (html: string) => string,
): ExtractedArticle {
	const parsed = new Readability(doc).parse();
	const fallbackTitle = normalizeWhitespace(doc.title ?? '') || 'Untitled Article';
	const title = normalizeWhitespace(parsed?.title ?? '') || fallbackTitle;

	let rawText = '';
	if (parsed?.content) {
		const cleanHtml = sanitizeHtml ? sanitizeHtml(parsed.content) : parsed.content;
		rawText = htmlToStructuredText(doc, cleanHtml);
	}
	if (!rawText && parsed?.textContent) {
		rawText = parsed.textContent
			.split(/\n{2,}/)
			.map((p) => normalizeWhitespace(p))
			.filter(Boolean)
			.join('\n\n');
	}
	if (!rawText) {
		rawText = normalizeWhitespace(doc.body?.textContent ?? '');
	}

	const sections = splitIntoSections(rawText);
	const wordCount = sections.reduce((sum, s) => sum + s.wordCount, 0);

	return {
		title,
		byline: parsed?.byline ? normalizeWhitespace(parsed.byline) : undefined,
		siteName: parsed?.siteName ? normalizeWhitespace(parsed.siteName) : undefined,
		excerpt: parsed?.excerpt ? normalizeWhitespace(parsed.excerpt) : undefined,
		rawText,
		wordCount,
		sections,
	};
}
