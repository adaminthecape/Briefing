import { z } from 'zod';
import type { LlmBackend } from '../llm/backend.js';
import type { LlmClient } from '../llm/openai.js';
import { isAbortError } from '../utils/errors.js';
import { parseJson } from '../utils/json.js';
import {
	buildExtractiveSummary,
	chunkSectionsForSummary,
	estimateListenSeconds,
	estimateWordCount,
} from './chunker.js';
import type { ArticleSection, BriefingSummary } from './schema.js';

export interface SummarizerLlmOptions {
	backend?: LlmBackend;
	baseUrl: string;
	apiKey: string;
	apiKeyRef?: string;
	model: string;
	timeoutMs: number;
}

const RawAiSummarySchema = z.object({
	headline: z.string().min(1),
	summary: z.string().min(1),
	takeaways: z.array(z.string().min(1)).min(1).max(6),
	spokenScript: z.string().min(1),
});

function extractJsonObject(raw: string): string {
	const trimmed = raw.trim();
	const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
	if (fenced) {
		return fenced[1].trim();
	}
	const firstBrace = trimmed.indexOf('{');
	const lastBrace = trimmed.lastIndexOf('}');
	if (firstBrace !== -1 && lastBrace > firstBrace) {
		return trimmed.slice(firstBrace, lastBrace + 1);
	}
	return trimmed;
}

async function summarizeChunk(
	llm: LlmClient,
	llmOptions: SummarizerLlmOptions,
	chunkText: string,
	signal?: AbortSignal,
): Promise<string> {
	const reply = await llm.chat({
		...llmOptions,
		tools: [],
		signal,
		messages: [
			{
				role: 'system',
				content:
					'Summarize the excerpt in 3-4 concise factual bullet points. Preserve key numbers, names, and claims. Do not invent facts.',
			},
			{
				role: 'user',
				content: chunkText,
			},
		],
	});
	return reply.content.trim();
}

/**
 * Generates an AI audio briefing using map-reduce chunking for long articles.
 * Falls back to `buildExtractiveSummary` if the model fails to return valid JSON
 * (unless aborted via `signal`).
 */
export async function generateBriefingSummary(options: {
	llm: LlmClient;
	llmOptions: SummarizerLlmOptions;
	title: string;
	sections: ArticleSection[];
	signal?: AbortSignal;
}): Promise<BriefingSummary> {
	const { llm, llmOptions, title, sections, signal } = options;
	if (sections.length === 0) {
		return buildExtractiveSummary(title, sections);
	}

	const chunks = chunkSectionsForSummary(sections);
	let synthesisInput: string;

	try {
		if (chunks.length === 1) {
			synthesisInput = chunks[0].text;
		} else {
			const chunkNotes: string[] = [];
			for (const chunk of chunks) {
				const note = await summarizeChunk(llm, llmOptions, chunk.text, signal);
				if (note) {
					chunkNotes.push(`Part ${chunk.chunkIndex + 1}:\n${note}`);
				}
			}
			synthesisInput = chunkNotes.join('\n\n');
		}

		const reply = await llm.chat({
			...llmOptions,
			tools: [],
			signal,
			messages: [
				{
					role: 'system',
					content: [
						'You create concise audio briefings from articles.',
						'Return ONLY valid JSON with keys: "headline" (string), "summary" (2-3 sentences), "takeaways" (3-5 short strings), and "spokenScript" (a natural ~120-160 word script suitable for text-to-speech, with no markdown or bullet symbols).',
					].join(' '),
				},
				{
					role: 'user',
					content: `Title: ${title}\n\nContent:\n${synthesisInput}`,
				},
			],
		});

		const jsonText = extractJsonObject(reply.content);
		const parsed = parseJson(jsonText, 'AI briefing summary');
		const validated = RawAiSummarySchema.safeParse(parsed);
		if (!validated.success) {
			return buildExtractiveSummary(title, sections);
		}

		const scriptWords = estimateWordCount(validated.data.spokenScript);
		return {
			...validated.data,
			estimatedListenSeconds: estimateListenSeconds(scriptWords),
			source: 'ai',
		};
	} catch (err) {
		if (isAbortError(err) || signal?.aborted) {
			throw err;
		}
		return buildExtractiveSummary(title, sections);
	}
}
