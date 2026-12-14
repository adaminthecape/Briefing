import type { ArticleSection, BriefingSummary } from './schema.js';

const WORDS_PER_MINUTE = 150;
const DEFAULT_SECTION_TARGET_WORDS = 160;
const DEFAULT_CHUNK_MAX_WORDS = 550;

export interface ArticleChunk {
	chunkIndex: number;
	heading?: string;
	sectionIds: string[];
	text: string;
	wordCount: number;
}

export function estimateWordCount(text: string): number {
	const trimmed = text.trim();
	if (!trimmed) return 0;
	return trimmed.split(/\s+/).length;
}

export function estimateListenSeconds(wordCount: number): number {
	if (wordCount <= 0) return 0;
	return Math.max(5, Math.round((wordCount / WORDS_PER_MINUTE) * 60));
}

function normalizeWhitespace(text: string): string {
	return text.replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').trim();
}

function flushSection(
	sections: ArticleSection[],
	heading: string | undefined,
	paragraphs: string[],
): void {
	const combined = paragraphs.join('\n\n').trim();
	if (!combined) return;
	const index = sections.length;
	sections.push({
		id: `sec-${index + 1}`,
		index,
		...(heading ? { heading } : {}),
		text: combined,
		wordCount: estimateWordCount(combined),
	});
}

/**
 * Splits raw article text or Markdown into TTS-friendly sections (~120-200 words)
 * while preserving heading boundaries.
 */
export function splitIntoSections(
	rawText: string,
	targetWords = DEFAULT_SECTION_TARGET_WORDS,
): ArticleSection[] {
	const normalized = normalizeWhitespace(rawText);
	if (!normalized) return [];

	const blocks = normalized
		.split(/\n{2,}/)
		.map((b) => b.trim())
		.filter(Boolean);

	const sections: ArticleSection[] = [];
	let currentHeading: string | undefined;
	let buffer: string[] = [];
	let bufferWords = 0;

	for (const block of blocks) {
		const headingMatch = block.match(/^#{1,4}\s+(.+)$/);
		if (headingMatch) {
			flushSection(sections, currentHeading, buffer);
			currentHeading = headingMatch[1].trim();
			buffer = [];
			bufferWords = 0;
			continue;
		}

		const blockWords = estimateWordCount(block);
		if (bufferWords > 0 && bufferWords + blockWords > targetWords) {
			flushSection(sections, currentHeading, buffer);
			currentHeading = undefined;
			buffer = [block];
			bufferWords = blockWords;
		} else {
			buffer.push(block);
			bufferWords += blockWords;
		}
	}

	flushSection(sections, currentHeading, buffer);
	return sections;
}

/**
 * Groups sections into token-budgeted chunks for map-reduce summarization.
 */
export function chunkSectionsForSummary(
	sections: ArticleSection[],
	maxWordsPerChunk = DEFAULT_CHUNK_MAX_WORDS,
): ArticleChunk[] {
	const chunks: ArticleChunk[] = [];
	let currentSections: ArticleSection[] = [];
	let currentWords = 0;

	const pushChunk = (): void => {
		if (currentSections.length === 0) return;
		const text = currentSections
			.map((s) => (s.heading ? `## ${s.heading}\n${s.text}` : s.text))
			.join('\n\n');
		chunks.push({
			chunkIndex: chunks.length,
			heading: currentSections.find((s) => s.heading)?.heading,
			sectionIds: currentSections.map((s) => s.id),
			text,
			wordCount: currentWords,
		});
		currentSections = [];
		currentWords = 0;
	};

	for (const section of sections) {
		if (currentWords > 0 && currentWords + section.wordCount > maxWordsPerChunk) {
			pushChunk();
		}
		currentSections.push(section);
		currentWords += section.wordCount;
	}
	pushChunk();

	return chunks;
}

function firstSentence(text: string): string {
	const cleaned = text.replace(/\s+/g, ' ').trim();
	const match = cleaned.match(/^(.+?[.!?])(?:\s|$)/);
	if (match && match[1].length <= 240) {
		return match[1];
	}
	return cleaned.length <= 200 ? cleaned : `${cleaned.slice(0, 197).trimEnd()}...`;
}

/**
 * Deterministic, zero-LLM fallback summary so the app works immediately
 * even before WebGPU loads or without an API key.
 */
export function buildExtractiveSummary(
	title: string,
	sections: ArticleSection[],
): BriefingSummary {
	if (sections.length === 0) {
		return {
			headline: title,
			summary: 'No readable content was found in this article.',
			takeaways: ['Paste article text directly to generate a briefing.'],
			spokenScript: `${title}. No readable content was found in this article.`,
			estimatedListenSeconds: 5,
			source: 'extractive',
		};
	}

	const lead = firstSentence(sections[0].text);
	const takeaways: string[] = [];
	for (const section of sections) {
		if (takeaways.length >= 4) break;
		if (section.heading) {
			takeaways.push(`${section.heading}: ${firstSentence(section.text)}`);
		} else if (section.index > 0) {
			takeaways.push(firstSentence(section.text));
		}
	}
	if (takeaways.length === 0) {
		takeaways.push(lead);
	}

	const spokenParts = [title, lead, ...takeaways.slice(0, 3)];
	const spokenScript = spokenParts.join('. ').replace(/\.\.+/g, '.');

	return {
		headline: title,
		summary: lead,
		takeaways,
		spokenScript,
		estimatedListenSeconds: estimateListenSeconds(estimateWordCount(spokenScript)),
		source: 'extractive',
	};
}
