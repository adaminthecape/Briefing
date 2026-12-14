import type { ArticleSection, BriefingRecord } from './schema.js';

export const DEFAULT_QA_CONTEXT_WORDS = 1800;

export interface ArticleQaContext {
	mode: 'full' | 'excerpted';
	contextText: string;
	includedSectionCount: number;
	totalSectionCount: number;
}

function formatSection(section: ArticleSection): string {
	const header = section.heading
		? `[Section ${section.index + 1}: ${section.heading}]`
		: `[Section ${section.index + 1}]`;
	return `${header}\n${section.text}`;
}

function selectRelevantSections(
	sections: readonly ArticleSection[],
	question: string,
	maxWords: number,
): ArticleSection[] {
	const terms = question
		.toLowerCase()
		.split(/\s+/)
		.map((t) => t.replace(/[^\p{L}\p{N}_-]/gu, ''))
		.filter((t) => t.length >= 2);

	const scored = sections.map((section) => {
		const haystack = `${section.heading ?? ''} ${section.text}`.toLowerCase();
		const hits = terms.reduce((count, term) => count + (haystack.includes(term) ? 1 : 0), 0);
		return { section, hits };
	});

	scored.sort((a, b) => b.hits - a.hits || a.section.index - b.section.index);

	const selected: ArticleSection[] = [];
	let usedWords = 0;
	for (const { section } of scored) {
		if (selected.length > 0 && usedWords + section.wordCount > maxWords) {
			continue;
		}
		selected.push(section);
		usedWords += section.wordCount;
		if (usedWords >= maxWords) break;
	}

	return selected.sort((a, b) => a.index - b.index);
}

/**
 * Builds a token-budgeted article context string for tool-free Q&A.
 * Includes the full article when it fits within `maxWords`, or the summary plus
 * the most relevant sections for longer articles.
 */
export function buildArticleQaContext(
	article: BriefingRecord,
	question: string,
	maxWords = DEFAULT_QA_CONTEXT_WORDS,
): ArticleQaContext {
	if (article.wordCount <= maxWords) {
		return {
			mode: 'full',
			contextText: [
				`Title: ${article.title}`,
				'',
				...article.sections.map(formatSection),
			].join('\n\n'),
			includedSectionCount: article.sections.length,
			totalSectionCount: article.sections.length,
		};
	}

	const summaryBudget = Math.min(250, Math.floor(maxWords * 0.2));
	const sectionBudget = Math.max(1, maxWords - summaryBudget);
	const selected = selectRelevantSections(article.sections, question, sectionBudget);

	const parts = [
		`Title: ${article.title}`,
		`Summary: ${article.summary.summary}`,
		`Key takeaways:\n${article.summary.takeaways.map((t) => `- ${t}`).join('\n')}`,
		`Relevant excerpts (${selected.length} of ${article.sections.length} sections):`,
		...selected.map(formatSection),
	];

	return {
		mode: 'excerpted',
		contextText: parts.join('\n\n'),
		includedSectionCount: selected.length,
		totalSectionCount: article.sections.length,
	};
}
