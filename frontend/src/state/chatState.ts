import { computed, readonly, ref } from 'vue';
import type { ChatToolCall, ChatTurn } from '@/types/chat.js';
import { toErrorMessage } from '@/state/asyncState.js';

export interface ChatMessageItem {
	id: string;
	role: 'user' | 'assistant';
	text: string;
	reasoning?: string;
	tools?: ChatToolCall[];
	createdAt?: string;
	streaming?: boolean;
}

export interface ChatStreamCallbacks {
	onDelta?: (chunk: string) => void;
	onReasoningDelta?: (chunk: string) => void;
	onToolCall?: (tool: ChatToolCall) => void;
}

export interface ChatSendResult {
	reply: string;
	reasoning?: string;
	toolEvents?: ChatToolCall[];
	toolErrors?: number;
}

export interface ChatSessionAdapter {
	loadHistory: () => Promise<ChatTurn[]>;
	sendMessage: (message: string, callbacks: ChatStreamCallbacks) => Promise<ChatSendResult>;
	retryLastMessage?: (callbacks: ChatStreamCallbacks) => Promise<ChatSendResult>;
	clearHistory: () => Promise<void>;
	onTurnComplete?: (result: ChatSendResult) => Promise<void> | void;
}

let nextMessageId = 1;
function createMessageId(prefix: string): string {
	return `${prefix}-${nextMessageId++}`;
}

function mapTurnsToMessages(turns: readonly ChatTurn[]): ChatMessageItem[] {
	return turns.map((turn) => ({
		id: createMessageId(turn.role),
		role: turn.role,
		text: turn.text,
		tools: turn.tools && turn.tools.length > 0 ? [...turn.tools] : undefined,
		createdAt: turn.created_at,
		streaming: false,
	}));
}

/**
 * Creates a reusable, reactive, streaming-capable chat controller.
 * Can be bound to any chat context (task instance, category, etc.) via `ChatSessionAdapter`.
 */
export function createChatController(adapter: ChatSessionAdapter) {
	const messages = ref<ChatMessageItem[]>([]);
	const loading = ref(false);
	const sending = ref(false);
	const clearing = ref(false);
	const error = ref<string | null>(null);

	function reset(): void {
		messages.value = [];
		loading.value = false;
		sending.value = false;
		clearing.value = false;
		error.value = null;
	}

	async function load(): Promise<void> {
		loading.value = true;
		error.value = null;
		try {
			const turns = await adapter.loadHistory();
			messages.value = mapTurnsToMessages(turns);
		} catch (err) {
			error.value = toErrorMessage(err);
		} finally {
			loading.value = false;
		}
	}

	const canRetry = computed(
		() =>
			Boolean(adapter.retryLastMessage) &&
			messages.value.some((m) => m.role === 'user'),
	);

	async function runAssistantTurn(
		run: (callbacks: ChatStreamCallbacks) => Promise<ChatSendResult>,
		assistantId: string,
	): Promise<boolean> {
		const updateAssistant = (updater: (current: ChatMessageItem) => ChatMessageItem): void => {
			const index = messages.value.findIndex((m) => m.id === assistantId);
			if (index === -1) {
				return;
			}
			const next = [...messages.value];
			next[index] = updater(next[index]);
			messages.value = next;
		};

		try {
			const result = await run({
				onDelta(chunk) {
					updateAssistant((m) => ({ ...m, text: m.text + chunk }));
				},
				onReasoningDelta(chunk) {
					updateAssistant((m) => ({ ...m, reasoning: (m.reasoning ?? '') + chunk }));
				},
				onToolCall(tool) {
					updateAssistant((m) => ({ ...m, tools: [...(m.tools ?? []), tool] }));
				},
			});

			updateAssistant((m) => ({
				...m,
				text: result.reply,
				reasoning: result.reasoning || undefined,
				tools: result.toolEvents?.length ? [...result.toolEvents] : undefined,
				streaming: false,
			}));

			await adapter.onTurnComplete?.(result);
			return true;
		} catch (err) {
			error.value = toErrorMessage(err);
			messages.value = messages.value.filter((m) => m.id !== assistantId);
			return false;
		} finally {
			sending.value = false;
		}
	}

	async function send(rawText: string): Promise<boolean> {
		const text = rawText.trim();
		if (!text || sending.value) {
			return false;
		}
		sending.value = true;
		error.value = null;

		const userMsg: ChatMessageItem = {
			id: createMessageId('user'),
			role: 'user',
			text,
			streaming: false,
		};
		const assistantId = createMessageId('assistant');
		const assistantMsg: ChatMessageItem = {
			id: assistantId,
			role: 'assistant',
			text: '',
			reasoning: '',
			tools: [],
			streaming: true,
		};

		messages.value = [...messages.value, userMsg, assistantMsg];

		return runAssistantTurn(
			(callbacks) => adapter.sendMessage(text, callbacks),
			assistantId,
		);
	}

	async function retry(): Promise<boolean> {
		if (!adapter.retryLastMessage || sending.value) {
			return false;
		}
		let lastUserIdx = -1;
		for (let i = messages.value.length - 1; i >= 0; i--) {
			if (messages.value[i].role === 'user') {
				lastUserIdx = i;
				break;
			}
		}
		if (lastUserIdx === -1) {
			return false;
		}

		sending.value = true;
		error.value = null;

		const assistantId = createMessageId('assistant');
		const assistantMsg: ChatMessageItem = {
			id: assistantId,
			role: 'assistant',
			text: '',
			reasoning: '',
			tools: [],
			streaming: true,
		};
		messages.value = [...messages.value.slice(0, lastUserIdx + 1), assistantMsg];

		return runAssistantTurn(
			(callbacks) => adapter.retryLastMessage!(callbacks),
			assistantId,
		);
	}

	async function clear(): Promise<boolean> {
		if (clearing.value || sending.value) {
			return false;
		}
		clearing.value = true;
		error.value = null;
		try {
			await adapter.clearHistory();
			messages.value = [];
			return true;
		} catch (err) {
			error.value = toErrorMessage(err);
			return false;
		} finally {
			clearing.value = false;
		}
	}

	return {
		messages: readonly(messages),
		loading: readonly(loading),
		sending: readonly(sending),
		clearing: readonly(clearing),
		error: readonly(error),
		canRetry,
		load,
		send,
		retry,
		clear,
		reset,
	};
}
