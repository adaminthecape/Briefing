import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import type { ChatReply, ChatRequest, LlmClient, ModelListRequest } from '../../core/llm/openai.js';
import { AppError, createAbortError, isAbortError } from '../../core/utils/errors.js';

/** Payload of the `llm:delta` event emitted by the Rust `llm_chat` command. */
interface LlmDeltaEvent {
	streamId: string;
	text: string;
}

const LLM_DELTA_EVENT = 'llm:delta';

/**
 * Tauri LLM client that delegates HTTP requests to Rust commands so API keys
 * are resolved from the OS keyring in Rust and never sent from the WebView.
 */
export class TauriLlmClient implements LlmClient {
	async chat(request: ChatRequest): Promise<ChatReply> {
		if (!request.apiKeyRef) {
			throw new AppError('Missing API key reference for AI integration.', 'invalid');
		}
		if (request.signal?.aborted) {
			throw createAbortError();
		}

		const onContentDelta = request.onContentDelta;
		const streamId = onContentDelta ? crypto.randomUUID() : null;
		let settled = false;
		let unlisten: UnlistenFn | null = null;
		let onAbort: (() => void) | null = null;
		try {
			if (onContentDelta && streamId) {
				unlisten = await listen<LlmDeltaEvent>(LLM_DELTA_EVENT, (event) => {
					if (!settled && !request.signal?.aborted && event.payload.streamId === streamId) {
						onContentDelta(event.payload.text);
					}
				});
			}
			const invokePromise = invoke<ChatReply>('llm_chat', {
				request: {
					baseUrl: request.baseUrl,
					apiKeyRef: request.apiKeyRef,
					model: request.model,
					messages: request.messages,
					tools: request.tools,
					timeoutMs: request.timeoutMs,
					thinking: request.thinking ?? null,
					streamId,
				},
			});
			if (!request.signal) {
				return await invokePromise;
			}
			return await new Promise<ChatReply>((resolve, reject) => {
				onAbort = () => {
					settled = true;
					reject(createAbortError());
				};
				request.signal!.addEventListener('abort', onAbort, { once: true });
				invokePromise.then(resolve, reject);
			});
		} catch (err) {
			if (request.signal?.aborted || isAbortError(err)) {
				throw createAbortError();
			}
			const message = err instanceof Error ? err.message : String(err);
			throw new AppError(message);
		} finally {
			settled = true;
			if (onAbort && request.signal) {
				request.signal.removeEventListener('abort', onAbort);
			}
			unlisten?.();
		}
	}

	async listModels(request: ModelListRequest): Promise<string[]> {
		if (!request.apiKeyRef) {
			throw new AppError('Missing API key reference for AI integration.', 'invalid');
		}
		try {
			return await invoke<string[]>('llm_list_models', {
				request: {
					baseUrl: request.baseUrl,
					apiKeyRef: request.apiKeyRef,
					timeoutMs: request.timeoutMs,
				},
			});
		} catch (err) {
			const message = err instanceof Error ? err.message : String(err);
			throw new AppError(message);
		}
	}
}
