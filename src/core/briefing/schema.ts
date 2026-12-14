import { z } from 'zod';

export const ArticleSectionSchema = z.object({
	id: z.string().min(1),
	index: z.number().int().nonnegative(),
	heading: z.string().min(1).optional(),
	text: z.string().min(1),
	wordCount: z.number().int().nonnegative(),
});

export type ArticleSection = z.infer<typeof ArticleSectionSchema>;

export const BriefingSummarySchema = z.object({
	headline: z.string().min(1),
	summary: z.string().min(1),
	takeaways: z.array(z.string().min(1)).min(1),
	spokenScript: z.string().min(1),
	estimatedListenSeconds: z.number().int().nonnegative(),
	source: z.enum(['ai', 'extractive']),
});

export type BriefingSummary = z.infer<typeof BriefingSummarySchema>;

export const BriefingRecordSchema = z.object({
	id: z.string().regex(/^[a-zA-Z0-9_-]+$/, 'Invalid briefing id'),
	title: z.string().min(1),
	byline: z.string().min(1).optional(),
	siteName: z.string().min(1).optional(),
	sourceUrl: z.string().url().optional(),
	wordCount: z.number().int().nonnegative(),
	sections: z.array(ArticleSectionSchema).min(1),
	summary: BriefingSummarySchema,
	createdAt: z.string().min(1),
	updatedAt: z.string().min(1),
	isSample: z.boolean().optional(),
});

export type BriefingRecord = z.infer<typeof BriefingRecordSchema>;

export interface BriefingListItem {
	id: string;
	title: string;
	siteName?: string;
	sourceUrl?: string;
	wordCount: number;
	estimatedListenSeconds: number;
	summarySource: 'ai' | 'extractive';
	updatedAt: string;
	isSample?: boolean;
}
