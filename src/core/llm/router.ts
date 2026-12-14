import { PipelineError } from '../utils/errors.js';
import { DEFAULT_LLM_BACKEND, type LlmBackend } from './backend.js';
import {
	createInlineToolCallStreamFilter,
	extractInlineToolCalls,
} from './inline-tool-calls.js';
import type { ChatReply, ChatRequest, LlmClient, ModelListRequest } from './openai.js';

/** The clients a host provides. A backend missing from this map is unavailable on that host. */
export type LlmClientsByBackend = Partial<Record<LlmBackend, LlmClient>>;

/** Sends each request to the client for its backend, so callers never choose an implementation. */
export class RoutingLlmClient implements LlmClient {
	constructor(private readonly clients: LlmClientsByBackend) {}

	async chat(request: ChatRequest): Promise<ChatReply> {
		const streamFilter = createInlineToolCallStreamFilter(request.onContentDelta);
		const reply = await this.clientFor(request.backend).chat(
			request.onContentDelta
				? { ...request, onContentDelta: (text) => streamFilter.push(text) }
				: request,
		);
		streamFilter.flush();

		if (reply.toolCalls.length === 0) {
			const extracted = extractInlineToolCalls(reply.content);
			if (extracted.toolCalls.length > 0) {
				return {
					...reply,
					content: extracted.content,
					toolCalls: extracted.toolCalls,
				};
			}
		}
		return reply;
	}

	async listModels(request: ModelListRequest): Promise<string[]> {
		return await this.clientFor(request.backend).listModels(request);
	}

	private clientFor(backend: LlmBackend | undefined): LlmClient {
		const key = backend ?? DEFAULT_LLM_BACKEND;
		const client = this.clients[key];
		if (client === undefined) {
			throw new PipelineError(`The "${key}" AI backend is not available on this platform.`);
		}
		return client;
	}
}
