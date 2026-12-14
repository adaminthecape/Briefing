import OpenAI, { APIConnectionError, APIConnectionTimeoutError, APIError } from 'openai';
import { PipelineError, createAbortError, errorCode, isAbortError } from '../utils/errors.js';
import type { ThinkingLevel } from './thinking.js';
import type { LlmBackend } from './backend.js';
import {
	createInlineToolCallStreamFilter,
	extractInlineToolCalls,
} from './inline-tool-calls.js';

/** The only module that imports `openai`. The rest of the app talks to the model through these types. */

export interface ToolDefinition {
	name: string;
	description: string;
	parameters: Record<string, unknown>;
}

export interface ToolCall {
	id: string;
	name: string;
	/** Raw JSON text, exactly as the model produced it. */
	arguments: string;
}

export type ChatMessage =
	| { role: 'system' | 'user'; content: string }
	| { role: 'assistant'; content: string; reasoning?: string | null; toolCalls?: ToolCall[] }
	| { role: 'tool'; toolCallId: string; content: string };

export interface ChatRequest {
	/** Which implementation answers. Omitted means `http`. */
	backend?: LlmBackend;
	/** OpenAI-compatible API root, including `/v1`, for example `http://localhost:11434/v1`. */
	baseUrl: string;
	apiKey: string;
	apiKeyRef?: string;
	model: string;
	messages: ChatMessage[];
	tools: ToolDefinition[];
	timeoutMs: number;
	/** Omitted when undefined, so the provider's own default applies. `false` sends `none`. */
	thinking?: ThinkingLevel;
	/** Receives each text fragment as it streams in. The returned promise still resolves with the full reply. */
	onContentDelta?: (text: string) => void;
	/** Receives each reasoning fragment as it streams in, when the provider streams reasoning. */
	onReasoningDelta?: (text: string) => void;
	/** Optional signal to cancel the in-flight request. */
	signal?: AbortSignal;
}

export interface ChatReply {
	content: string;
	reasoning?: string | null;
	/** Reasoning tokens the provider reports in `usage`. `null` when it does not report them. */
	reasoningTokens?: number | null;
	toolCalls: ToolCall[];
}

type WireMessage = OpenAI.Chat.Completions.ChatCompletionMessageParam;
type WireTool = OpenAI.Chat.Completions.ChatCompletionTool;
type WireToolCall = OpenAI.Chat.Completions.ChatCompletionMessageToolCall;
type WireChunk = OpenAI.Chat.Completions.ChatCompletionChunk;
type ReasoningEffort = OpenAI.ReasoningEffort;

export interface ModelListRequest {
	backend?: LlmBackend;
	baseUrl: string;
	apiKey: string;
	apiKeyRef?: string;
	timeoutMs: number;
}

export interface LlmClient {
	chat(request: ChatRequest): Promise<ChatReply>;
	listModels(request: ModelListRequest): Promise<string[]>;
}

function createClient(request: ModelListRequest): OpenAI {
	return new OpenAI({
		baseURL: request.baseUrl.replace(/\/+$/, ''),
		apiKey: request.apiKey,
		timeout: request.timeoutMs,
		maxRetries: 0,
	});
}

/** Lists the model ids offered by an OpenAI-compatible endpoint, sorted by name. */
export async function listProviderModels(request: ModelListRequest): Promise<string[]> {
	try {
		const page = await createClient(request).models.list();
		return page.data.map((model) => model.id).sort();
	} catch (err) {
		throw toPipelineError(err, request);
	}
}

/** Sends one streaming chat request to an OpenAI-compatible endpoint and resolves with the full reply. */
export async function chat(request: ChatRequest): Promise<ChatReply> {
	if (request.signal?.aborted) {
		throw createAbortError();
	}
	const client = createClient(request);

	try {
		const stream = await client.chat.completions.create(
			{
				model: request.model,
				messages: request.messages.map(toWireMessage),
				stream: true,
				stream_options: { include_usage: true },
				...(request.tools.length > 0 ? {
					tools: request.tools.map(toWireTool),
					tool_choice: 'required'
				} : {}),
				...(request.thinking === undefined
					? {}
					: { reasoning_effort: toReasoningEffort(request.thinking) }),
			},
			request.signal ? { signal: request.signal } : undefined,
		);
		return await readChatStream(
			stream,
			request.onContentDelta,
			request.onReasoningDelta,
			request.signal,
		);
	} catch (err) {
		if (request.signal?.aborted || isAbortError(err)) {
			throw createAbortError();
		}
		throw err instanceof PipelineError ? err : toPipelineError(err, request);
	}
}

/**
 * Joins the chunks of a streamed chat completion into one reply. Tool calls arrive in fragments keyed
 * by `index`, so their ids, names, and argument text are merged per index.
 */
export async function readChatStream(
	chunks: AsyncIterable<WireChunk>,
	onContentDelta?: (text: string) => void,
	onReasoningDelta?: (text: string) => void,
	signal?: AbortSignal,
): Promise<ChatReply> {
	let content = '';
	let reasoning: string | null = null;
	let reasoningTokens: number | null = null;
	let sawChoice = false;
	const partials = new Map<number, ToolCall>();
	const streamFilter = createInlineToolCallStreamFilter(onContentDelta);

	for await (const chunk of chunks) {
		if (signal?.aborted) {
			throw createAbortError();
		}
		if (chunk.usage) {
			reasoningTokens = chunk.usage.completion_tokens_details?.reasoning_tokens ?? null;
		}
		const delta = chunk.choices[0]?.delta;
		if (delta === undefined) {
			continue;
		}
		sawChoice = true;
		if (delta.content) {
			content += delta.content;
			streamFilter.push(delta.content);
		}
		if ('reasoning' in delta && typeof delta.reasoning === 'string' && delta.reasoning !== '') {
			reasoning = (reasoning ?? '') + delta.reasoning;
			onReasoningDelta?.(delta.reasoning);
		}
		for (const fragment of delta.tool_calls ?? []) {
			const partial = partials.get(fragment.index) ?? { id: '', name: '', arguments: '' };
			partial.id = fragment.id ?? partial.id;
			partial.name = fragment.function?.name ?? partial.name;
			partial.arguments += fragment.function?.arguments ?? '';
			partials.set(fragment.index, partial);
		}
	}

	streamFilter.flush();

	if (!sawChoice) {
		throw new PipelineError('The AI provider returned an unexpected response.');
	}

	let toolCalls = [...partials.entries()]
		.sort(([a], [b]) => a - b)
		.map(([, call]) => call);

	if (toolCalls.length === 0) {
		const extracted = extractInlineToolCalls(content);
		if (extracted.toolCalls.length > 0) {
			content = extracted.content;
			toolCalls = extracted.toolCalls;
		}
	}

	return {
		content,
		reasoning,
		reasoningTokens,
		toolCalls,
	};
}

function toWireMessage(message: ChatMessage): WireMessage {
	switch (message.role) {
		case 'assistant':
			return {
				role: 'assistant',
				content: message.content,
				...(message.toolCalls && message.toolCalls.length > 0
					? { tool_calls: message.toolCalls.map(toWireToolCall) }
					: {}),
			};
		case 'tool':
			return { role: 'tool', tool_call_id: message.toolCallId, content: message.content };
		case 'system':
		case 'user':
			return { role: message.role, content: message.content };
	}
}

function toWireToolCall(call: ToolCall): WireToolCall {
	return {
		id: call.id,
		type: 'function',
		function: { name: call.name, arguments: call.arguments },
	};
}

function toWireTool(tool: ToolDefinition): WireTool {
	return {
		type: 'function',
		function: { name: tool.name, description: tool.description, parameters: tool.parameters },
	};
}

/** `false` turns thinking off, which the OpenAI-style `reasoning_effort` field spells `none`. */
function toReasoningEffort(level: ThinkingLevel): ReasoningEffort {
	return ['low', 'medium', 'high'].includes(level) ? level : 'low';
}

function toPipelineError(err: unknown, request: ModelListRequest): PipelineError {
	if (err instanceof APIConnectionTimeoutError) {
		return new PipelineError(`The AI provider did not respond within ${request.timeoutMs} ms.`);
	}
	if (err instanceof APIConnectionError) {
		const detail = errorCode(err.cause) ?? errorCode(err) ?? err.message;
		return new PipelineError(`Cannot reach the AI provider at ${request.baseUrl} (${detail}).`);
	}
	if (err instanceof APIError) {
		return new PipelineError(
			`The AI provider returned HTTP ${err.status}: ${err.message.slice(0, 200)}`,
		);
	}
	const message = err instanceof Error ? err.message : String(err);
	return new PipelineError(`AI request failed: ${message}`);
}

export const openAiLlmClient: LlmClient = {
	chat,
	listModels: listProviderModels,
};
