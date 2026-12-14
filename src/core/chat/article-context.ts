import type { BriefingRecord } from '../briefing/schema.js';
import type { AttachedChatArticle } from './threads.js';

export const MAX_CHAT_ARTICLE_TOKENS = 1200;

/**
 * Formats a `BriefingRecord` into clean, readable plain text suitable for
 * attaching to an AI chat thread or passing through the text-trim summarizer.
 */
export function formatBriefingForChat(record: BriefingRecord): string {
	const headerLines = [`Title: ${record.title}`];
	if (record.byline) {
		headerLines.push(`Byline: ${record.byline}`);
	}
	if (record.sourceUrl) {
		headerLines.push(`Source: ${record.sourceUrl}`);
	}

	const sectionBlocks = record.sections.map((section) => {
		const heading = section.heading
			? `[Section ${section.index + 1}: ${section.heading}]`
			: `[Section ${section.index + 1}]`;
		return `${heading}\n${section.text}`;
	});

	return [headerLines.join('\n'), ...sectionBlocks].join('\n\n');
}

/**
 * Combines an optional user/thread system prompt with an optional attached
 * article context block for LLM requests.
 */
export function buildSystemPromptWithArticle(
	baseSystemPrompt: string | undefined,
	attachedArticle: AttachedChatArticle | undefined,
): string | undefined {
	const base = baseSystemPrompt?.trim();
	if (!attachedArticle) {
		return base || undefined;
	}

	const articleBlock = [
		`Attached article for reference ("${attachedArticle.title}"):`,
		'Use this attached article as context when answering the user. Be clear about what comes from the article versus general knowledge.',
		'',
		attachedArticle.contextText,
	].join('\n');

	return base ? `${base}\n\n${articleBlock}` : articleBlock;
}
