import type { ChatMessage } from './openai.js';
import { AppError } from '../utils/errors.js';

export const DEFAULT_MAX_PASTE_TOKENS = 250;

export interface TextSummaryHost {
	chat(
		history: readonly ChatMessage[],
		options?: {
			systemPrompt?: string;
			onContentDelta?: (delta: string) => void;
			signal?: AbortSignal;
		},
	): Promise<{ reply: string }>;
}

export interface SummarizeTextOptions {
	/** Human-readable label for the text being summarized (e.g. "job description", "resume / CV"). */
	label?: string;
	/** Full system prompt override. */
	systemPrompt?: string;
	/** Domain-specific extraction instructions used when `systemPrompt` is omitted. */
	instructions?: string;
	/** Token threshold above which summarization runs (defaults to `DEFAULT_MAX_PASTE_TOKENS`). */
	maxTokens?: number;
	onContentDelta?: (delta: string) => void;
	signal?: AbortSignal;
}

/**
 * Estimates token count using the standard ~4 characters per token heuristic for English text.
 */
export function estimateTokenCount(text: string): number {
	const trimmed = text.trim();
	if (!trimmed) return 0;
	return Math.ceil(trimmed.length / 4);
}

function buildDefaultSystemPrompt(options: SummarizeTextOptions): string {
	const label = options.label ?? 'text';
	const maxTokens = options.maxTokens ?? DEFAULT_MAX_PASTE_TOKENS;
	return [
		'You are a concise assistant.',
		options.instructions ??
			`Extract only the most important facts, requirements, and key points from the provided ${label}.`,
		`Omit boilerplate, filler, and redundant details.`,
		`Output a compact bulleted summary that fits within ${maxTokens} tokens.`,
		'Return only the extracted summary with no preamble or commentary.',
	].join(' ');
}

/**
 * Summarizes `text` via `host.chat` when its estimated token count exceeds `maxTokens`.
 * Returns the trimmed original text if it is already within the token limit.
 */
export async function summarizeLongText(
	host: TextSummaryHost,
	text: string,
	options: SummarizeTextOptions = {},
): Promise<string> {
	const trimmed = text.trim();
	const label = options.label ?? 'text';
	if (!trimmed) {
		throw new AppError(`Cannot summarize empty ${label}.`, 'invalid');
	}
	const maxTokens = options.maxTokens ?? DEFAULT_MAX_PASTE_TOKENS;
	if (estimateTokenCount(trimmed) <= maxTokens) {
		return trimmed;
	}

	const systemPrompt = options.systemPrompt ?? buildDefaultSystemPrompt(options);
	const result = await host.chat(
		[
			{
				role: 'user',
				content: `Summarize the key information from this ${label}:\n\n${trimmed}`,
			},
		],
		{
			systemPrompt,
			onContentDelta: options.onContentDelta,
			signal: options.signal,
		},
	);
	const summary = result.reply.trim();
	if (!summary) {
		throw new AppError('The model returned an empty summary.', 'failed');
	}
	return summary;
}

/**
 * Best-effort preprocessing for optional long text inputs: summarizes via LLM when over
 * `maxTokens`, and falls back to the trimmed original text if summarization fails.
 */
export async function preprocessLongText(
	host: TextSummaryHost,
	text?: string,
	options: SummarizeTextOptions = {},
): Promise<string | undefined> {
	const trimmed = text?.trim();
	if (!trimmed) return undefined;
	const maxTokens = options.maxTokens ?? DEFAULT_MAX_PASTE_TOKENS;
	if (estimateTokenCount(trimmed) <= maxTokens) {
		return trimmed;
	}

	try {
		return await summarizeLongText(host, trimmed, options);
	} catch {
		return trimmed;
	}
}
