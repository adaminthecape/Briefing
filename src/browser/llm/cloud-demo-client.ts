import type {
	ChatMessage,
	ChatReply,
	ChatRequest,
	LlmClient,
	ModelListRequest,
	ToolCall,
	ToolDefinition,
} from '../../core/llm/openai.js';
import { PipelineError, createAbortError, isAbortError } from '../../core/utils/errors.js';

export interface CloudDemoClientOptions {
	/** Base URL of the Cloudflare Worker proxy (e.g. `https://briefing-demo-ai.example.workers.dev`). */
	baseUrl: string;
	/** Optional callback returning a short-lived Turnstile-backed session token. */
	getSessionToken?: () => Promise<string | null>;
	/** Optional fetch override for unit tests. */
	fetchImpl?: typeof fetch;
}

interface WireMessage {
	role: 'system' | 'user' | 'assistant' | 'tool';
	content: string | null;
	tool_calls?: Array<{
		id: string;
		type: 'function';
		function: { name: string; arguments: string };
	}>;
	tool_call_id?: string;
}

interface WireTool {
	type: 'function';
	function: {
		name: string;
		description: string;
		parameters: Record<string, unknown>;
	};
}

interface StreamDeltaToolCall {
	index?: number;
	id?: string;
	function?: {
		name?: string;
		arguments?: string;
	};
}

interface StreamChunk {
	choices?: Array<{
		delta?: {
			content?: string | null;
			reasoning_content?: string | null;
			tool_calls?: StreamDeltaToolCall[];
		};
		message?: {
			content?: string | null;
			reasoning_content?: string | null;
			tool_calls?: Array<{
				id?: string;
				function?: { name?: string; arguments?: string };
			}>;
		};
	}>;
	error?: { message?: string; code?: string };
}

interface ProxyErrorBody {
	error?: string | { message?: string; code?: string };
	code?: string;
}

function toWireMessage(message: ChatMessage): WireMessage {
	if (message.role === 'tool') {
		return {
			role: 'tool',
			tool_call_id: message.toolCallId,
			content: message.content,
		};
	}
	if (message.role === 'assistant' && message.toolCalls && message.toolCalls.length > 0) {
		return {
			role: 'assistant',
			content: message.content || null,
			tool_calls: message.toolCalls.map((call) => ({
				id: call.id,
				type: 'function',
				function: {
					name: call.name,
					arguments: call.arguments,
				},
			})),
		};
	}
	return {
		role: message.role,
		content: message.content,
	};
}

function toWireTool(tool: ToolDefinition): WireTool {
	return {
		type: 'function',
		function: {
			name: tool.name,
			description: tool.description,
			parameters: tool.parameters,
		},
	};
}

function createTimedSignal(
	timeoutMs: number,
	upstream?: AbortSignal,
): { signal: AbortSignal; cleanup: () => void; wasTimedOut: () => boolean } {
	const controller = new AbortController();
	let timedOut = false;

	const onUpstreamAbort = () => {
		controller.abort(upstream?.reason ?? createAbortError());
	};

	if (upstream) {
		if (upstream.aborted) {
			onUpstreamAbort();
		} else {
			upstream.addEventListener('abort', onUpstreamAbort, { once: true });
		}
	}

	const timer =
		timeoutMs > 0
			? setTimeout(() => {
					timedOut = true;
					controller.abort(new Error('Request timed out'));
				}, timeoutMs)
			: null;

	return {
		signal: controller.signal,
		wasTimedOut: () => timedOut,
		cleanup: () => {
			if (timer !== null) {
				clearTimeout(timer);
			}
			if (upstream) {
				upstream.removeEventListener('abort', onUpstreamAbort);
			}
		},
	};
}

async function parseProxyError(response: Response): Promise<PipelineError> {
	let code: string | undefined;
	let message: string | undefined;

	try {
		const body = (await response.json()) as ProxyErrorBody;
		if (typeof body.error === 'string') {
			message = body.error;
		} else if (body.error && typeof body.error === 'object') {
			message = body.error.message;
			code = body.error.code;
		}
		if (!code && typeof body.code === 'string') {
			code = body.code;
		}
	} catch {
		// Ignore non-JSON error bodies and fall back to status-based messages.
	}

	if (code === 'daily_quota_exceeded') {
		return new PipelineError(
			'The shared daily free Cloud Demo AI quota (10,000 Neurons/day) has been reached. It resets at 00:00 UTC — switch to In-Browser AI or try again tomorrow.',
			'failed',
		);
	}
	if (response.status === 429) {
		return new PipelineError(
			message || 'Cloud Demo AI rate limit reached. Please wait a moment before sending another message.',
			'failed',
		);
	}
	if (response.status === 413) {
		return new PipelineError(
			message ||
				'This request is too large for the free Cloud Demo AI limit. Try shortening your prompt or trimming attached article text.',
			'invalid',
		);
	}
	if (response.status === 401 || response.status === 403) {
		return new PipelineError(
			message || 'Cloud Demo AI verification failed. Please reload the page and try again.',
			'failed',
		);
	}
	return new PipelineError(
		message || `Cloud Demo AI request failed (HTTP ${response.status}).`,
		'failed',
	);
}

/**
 * Browser-side `LlmClient` for the optional hosted Cloudflare Workers AI demo proxy.
 * Always talks exclusively to the build-configured proxy URL and never sends user API keys.
 */
export class BrowserCloudDemoLlmClient implements LlmClient {
	private readonly baseUrl: string;
	private readonly getSessionToken?: () => Promise<string | null>;
	private readonly fetchImpl: typeof fetch;

	constructor(options: CloudDemoClientOptions) {
		this.baseUrl = options.baseUrl.replace(/\/+$/, '');
		this.getSessionToken = options.getSessionToken;
		this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
	}

	private async buildHeaders(): Promise<Record<string, string>> {
		const headers: Record<string, string> = {
			'Content-Type': 'application/json',
		};
		if (this.getSessionToken) {
			const token = await this.getSessionToken();
			if (token) {
				headers['X-Demo-Session'] = token;
			}
		}
		return headers;
	}

	async listModels(request: ModelListRequest): Promise<string[]> {
		const timed = createTimedSignal(request.timeoutMs);
		try {
			const response = await this.fetchImpl(`${this.baseUrl}/v1/models`, {
				method: 'GET',
				headers: await this.buildHeaders(),
				signal: timed.signal,
			});
			if (!response.ok) {
				throw await parseProxyError(response);
			}
			const body = (await response.json()) as { data?: Array<{ id?: string }> };
			const ids = (body.data ?? [])
				.map((item) => item.id)
				.filter((id): id is string => typeof id === 'string' && id.trim().length > 0);
			return [...new Set(ids)];
		} catch (err) {
			if (err instanceof PipelineError) {
				throw err;
			}
			if (timed.wasTimedOut()) {
				throw new PipelineError('Cloud Demo AI model list request timed out.', 'failed');
			}
			const detail = err instanceof Error ? err.message : String(err);
			throw new PipelineError(`Could not reach Cloud Demo AI proxy: ${detail}`, 'failed');
		} finally {
			timed.cleanup();
		}
	}

	async chat(request: ChatRequest): Promise<ChatReply> {
		if (request.signal?.aborted) {
			throw createAbortError();
		}

		const timed = createTimedSignal(request.timeoutMs, request.signal);
		try {
			const response = await this.fetchImpl(`${this.baseUrl}/v1/chat/completions`, {
				method: 'POST',
				headers: await this.buildHeaders(),
				body: JSON.stringify({
					model: request.model,
					messages: request.messages.map(toWireMessage),
					stream: true,
					...(request.tools.length > 0
						? {
								tools: request.tools.map(toWireTool),
								tool_choice: 'auto',
							}
						: {}),
				}),
				signal: timed.signal,
			});

			if (!response.ok) {
				throw await parseProxyError(response);
			}

			const contentType = response.headers.get('content-type') ?? '';
			if (contentType.includes('application/json')) {
				return await this.parseJsonReply(response, request);
			}
			return await this.parseSseReply(response, request);
		} catch (err) {
			if (request.signal?.aborted || isAbortError(err)) {
				throw createAbortError();
			}
			if (err instanceof PipelineError) {
				throw err;
			}
			if (timed.wasTimedOut()) {
				throw new PipelineError('Cloud Demo AI request timed out.', 'failed');
			}
			const detail = err instanceof Error ? err.message : String(err);
			throw new PipelineError(`Cloud Demo AI connection failed: ${detail}`, 'failed');
		} finally {
			timed.cleanup();
		}
	}

	private async parseJsonReply(response: Response, request: ChatRequest): Promise<ChatReply> {
		const payload = (await response.json()) as StreamChunk;
		const message = payload.choices?.[0]?.message;
		const content = message?.content ?? '';
		const reasoning = message?.reasoning_content ?? null;
		if (content) {
			request.onContentDelta?.(content);
		}
		if (reasoning) {
			request.onReasoningDelta?.(reasoning);
		}
		const toolCalls: ToolCall[] = (message?.tool_calls ?? [])
			.filter((tc) => Boolean(tc.function?.name))
			.map((tc, index) => ({
				id: tc.id || `call_${index}`,
				name: tc.function!.name!,
				arguments: tc.function?.arguments ?? '{}',
			}));
		return {
			content,
			reasoning,
			reasoningTokens: null,
			toolCalls,
		};
	}

	private async parseSseReply(response: Response, request: ChatRequest): Promise<ChatReply> {
		const reader = response.body?.getReader();
		if (!reader) {
			throw new PipelineError('Cloud Demo AI returned an empty response stream.', 'failed');
		}

		const decoder = new TextDecoder();
		let buffer = '';
		let content = '';
		let reasoning = '';
		const toolCallMap = new Map<number, { id: string; name: string; arguments: string }>();

		const processLine = (rawLine: string): boolean => {
			const line = rawLine.trim();
			if (!line || line.startsWith(':') || !line.startsWith('data:')) {
				return false;
			}
			const data = line.slice('data:'.length).trim();
			if (data === '[DONE]') {
				return true;
			}
			let chunk: StreamChunk;
			try {
				chunk = JSON.parse(data) as StreamChunk;
			} catch {
				return false;
			}
			if (chunk.error?.message) {
				throw new PipelineError(chunk.error.message, 'failed');
			}
			const choice = chunk.choices?.[0];
			const delta = choice?.delta;
			if (!delta) {
				return false;
			}
			if (typeof delta.content === 'string' && delta.content.length > 0) {
				content += delta.content;
				request.onContentDelta?.(delta.content);
			}
			if (typeof delta.reasoning_content === 'string' && delta.reasoning_content.length > 0) {
				reasoning += delta.reasoning_content;
				request.onReasoningDelta?.(delta.reasoning_content);
			}
			if (Array.isArray(delta.tool_calls)) {
				for (const item of delta.tool_calls) {
					const idx = item.index ?? 0;
					const existing = toolCallMap.get(idx) ?? {
						id: item.id || `call_${idx}`,
						name: '',
						arguments: '',
					};
					if (item.id) {
						existing.id = item.id;
					}
					if (item.function?.name) {
						existing.name += item.function.name;
					}
					if (item.function?.arguments) {
						existing.arguments += item.function.arguments;
					}
					toolCallMap.set(idx, existing);
				}
			}
			return false;
		};

		try {
			while (true) {
				const { done, value } = await reader.read();
				if (done) {
					break;
				}
				buffer += decoder.decode(value, { stream: true });
				const lines = buffer.split(/\r?\n/);
				buffer = lines.pop() ?? '';
				for (const line of lines) {
					if (processLine(line)) {
						return {
							content,
							reasoning: reasoning || null,
							reasoningTokens: null,
							toolCalls: [...toolCallMap.entries()]
								.sort(([a], [b]) => a - b)
								.map(([, call]) => call)
								.filter((call) => call.name.length > 0),
						};
					}
				}
			}
			if (buffer.trim()) {
				processLine(buffer);
			}
		} finally {
			reader.releaseLock();
		}

		return {
			content,
			reasoning: reasoning || null,
			reasoningTokens: null,
			toolCalls: [...toolCallMap.entries()]
				.sort(([a], [b]) => a - b)
				.map(([, call]) => call)
				.filter((call) => call.name.length > 0),
		};
	}
}
