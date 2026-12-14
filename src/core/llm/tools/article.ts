import { z } from 'zod';
import { BriefingStore } from '../../briefing/storage.js';
import type { BriefingRecord } from '../../briefing/schema.js';
import { AppError } from '../../utils/errors.js';
import { createRegistry, defineTool, type ToolContext, type ToolRegistry } from './index.js';

export interface BriefingToolContext extends ToolContext {
	activeBriefingId?: string;
}

async function resolveBriefing(
	ctx: BriefingToolContext,
	briefingId?: string,
): Promise<BriefingRecord> {
	const targetId = briefingId ?? ctx.activeBriefingId;
	if (!targetId) {
		throw new AppError('No active article is selected.', 'invalid');
	}
	const store = new BriefingStore(ctx.fs);
	return store.get(targetId);
}

export const listArticleSectionsTool = defineTool({
	name: 'list_article_sections',
	description:
		'List the table of contents and section previews for the active article (or a specified briefingId).',
	schema: z.object({
		briefingId: z.string().min(1).optional(),
	}),
	async run(args, ctx: BriefingToolContext) {
		const briefing = await resolveBriefing(ctx, args.briefingId);
		return {
			briefingId: briefing.id,
			title: briefing.title,
			wordCount: briefing.wordCount,
			sections: briefing.sections.map((s) => ({
				id: s.id,
				index: s.index,
				heading: s.heading ?? null,
				wordCount: s.wordCount,
				preview: s.text.slice(0, 120),
			})),
		};
	},
});

export const readArticleSectionTool = defineTool({
	name: 'read_article_section',
	description: 'Read the full text of one section of the article by sectionId or 0-based index.',
	schema: z.object({
		briefingId: z.string().min(1).optional(),
		sectionId: z.string().min(1).optional(),
		index: z.number().int().nonnegative().optional(),
	}),
	async run(args, ctx: BriefingToolContext) {
		if (!args.sectionId && args.index === undefined) {
			throw new AppError('Provide either sectionId or index.', 'invalid');
		}
		const briefing = await resolveBriefing(ctx, args.briefingId);
		const section = briefing.sections.find((s) =>
			args.sectionId ? s.id === args.sectionId : s.index === args.index,
		);
		if (!section) {
			throw new AppError('Requested article section was not found.', 'not_found');
		}
		return {
			briefingId: briefing.id,
			title: briefing.title,
			section,
		};
	},
});

export const searchArticleTool = defineTool({
	name: 'search_article',
	description:
		'Search the active article for keywords or phrases and return matching section excerpts.',
	schema: z.object({
		query: z.string().min(1),
		briefingId: z.string().min(1).optional(),
		maxResults: z.number().int().min(1).max(10).optional(),
	}),
	async run(args, ctx: BriefingToolContext) {
		const briefing = await resolveBriefing(ctx, args.briefingId);
		const terms = args.query
			.toLowerCase()
			.split(/\s+/)
			.map((t) => t.trim())
			.filter(Boolean);
		const limit = args.maxResults ?? 4;

		const scored = briefing.sections
			.map((section) => {
				const haystack = `${section.heading ?? ''} ${section.text}`.toLowerCase();
				const hits = terms.reduce((count, term) => count + (haystack.includes(term) ? 1 : 0), 0);
				return { section, hits };
			})
			.filter((item) => item.hits > 0)
			.sort((a, b) => b.hits - a.hits)
			.slice(0, limit);

		return {
			briefingId: briefing.id,
			query: args.query,
			matches: scored.map(({ section, hits }) => ({
				id: section.id,
				index: section.index,
				heading: section.heading ?? null,
				matchedTerms: hits,
				text: section.text,
			})),
		};
	},
});

export function createArticleToolRegistry(): ToolRegistry<BriefingToolContext> {
	return createRegistry<BriefingToolContext>([
		listArticleSectionsTool,
		readArticleSectionTool,
		searchArticleTool,
	]);
}
