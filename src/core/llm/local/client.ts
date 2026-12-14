import { createAbortError } from '../../utils/errors.js';
import type {
	ChatReply,
	ChatRequest,
	LlmClient,
	ModelListRequest,
	ToolDefinition,
} from '../openai.js';
import {
	parseLocalReply,
	partialReplyText,
	toLocalMessages,
	TOOL_KEY_PREFIX,
	type LocalMessage,
} from './protocol.js';
import { toolValueGate, type ToolValueGate } from './tool-value-gate.js';

export interface LocalModelPreset {
	id: string;
	/** Shown in pickers, with the approximate q4f16 download size. */
	label: string;
}

/**
 * Models the in-browser backend can run, in the order they are offered. The host's runtime must know
 * how to load each one. The first entry is the default.
 */
export const LOCAL_MODEL_PRESETS: readonly LocalModelPreset[] = [
	{ id: 'HuggingFaceTB/SmolLM2-135M-Instruct', label: 'SmolLM2 135M Instruct (~0.1 GB)' },
	{ id: 'onnx-community/Qwen3-0.6B-ONNX', label: 'Qwen3 0.6B (~0.6 GB)' },
	{ id: 'onnx-community/Qwen2.5-0.5B-Instruct', label: 'Qwen2.5 0.5B Instruct (~0.5 GB)' },
	{ id: 'onnx-community/Qwen2.5-1.5B-Instruct', label: 'Qwen2.5 1.5B Instruct (~1.2 GB)' },
	{ id: 'onnx-community/Qwen3.5-0.8B-ONNX', label: 'Qwen3.5 0.8B (~0.5 GB)' },
];

const LOCAL_MAX_NEW_TOKENS = 512;

export interface LocalGenerateRequest {
	modelId: string;
	messages: LocalMessage[];
	tools: ToolDefinition[];
	/** Text the model continues from. The runtime places it after the chat template's generation prompt. */
	prefill: string;
	/** Limits which tokens may be chosen while the tool value is being written, or null in no-tools mode. */
	gate: ToolValueGate | null;
	maxNewTokens: number;
	/** Receives the text generated after the prefill each time new text is available. */
	onText: (generated: string) => void;
}

/** The host's on-device model. Loading, tokenising and sampling belong to the host, not core. */
export interface LocalModelRuntime {
	/** Resolves with the text generated after the prefill. */
	generate(request: LocalGenerateRequest): Promise<string>;
}

/**
 * An `LlmClient` for on-device models. It writes the tool-call prefix itself, streams the reply
 * text, and ignores `baseUrl` and `apiKey`, which do not apply to a local model.
 */
export class LocalLlmClient implements LlmClient {
	constructor(private readonly runtime: LocalModelRuntime) {}

	async chat(request: ChatRequest): Promise<ChatReply> {
		if (request.signal?.aborted) {
			throw createAbortError();
		}
		const useTools = request.tools.length > 0;
		const allowed = request.tools.map((tool) => tool.name);
		let emitted = '';
		const generatePromise = this.runtime.generate({
			modelId: request.model,
			messages: toLocalMessages(request.messages, request.tools),
			tools: request.tools,
			prefill: useTools ? TOOL_KEY_PREFIX : '',
			gate: useTools ? toolValueGate(allowed) : null,
			maxNewTokens: LOCAL_MAX_NEW_TOKENS,
			onText: (text) => {
				if (request.signal?.aborted || !request.onContentDelta) return;
				const reply = useTools ? partialReplyText(text) : text;
				if (reply.length > emitted.length) {
					request.onContentDelta(reply.slice(emitted.length));
					emitted = reply;
				}
			},
		});
		const generated = request.signal
			? await new Promise<string>((resolve, reject) => {
					const onAbort = () => reject(createAbortError());
					request.signal!.addEventListener('abort', onAbort, { once: true });
					generatePromise.then(
						(val) => {
							request.signal!.removeEventListener('abort', onAbort);
							resolve(val);
						},
						(err) => {
							request.signal!.removeEventListener('abort', onAbort);
							reject(err);
						},
					);
				})
			: await generatePromise;
		if (!useTools) {
			return { content: generated.trim(), toolCalls: [] };
		}
		return parseLocalReply(generated, allowed, `local-${request.messages.length}`);
	}

	async listModels(_request: ModelListRequest): Promise<string[]> {
		return LOCAL_MODEL_PRESETS.map((preset) => preset.id);
	}
}
