<script setup lang="ts">
import { onMounted } from 'vue';
import { ChatHistoryStore, type StoredChatTurn } from '@core/chat/index.js';
import type { ChatMessage } from '@core/llm/openai.js';
import ChatPanel from '@/components/chat/ChatPanel.vue';
import UiPageHeader from '@/components/ui/UiPageHeader.vue';
import { getAppService } from '@/services/tauriApp.js';
import { createChatController, type ChatStreamCallbacks } from '@/state/chatState.js';

async function getStore(): Promise<ChatHistoryStore> {
	const service = await getAppService();
	const fs = await service.getTrackedFs();
	return new ChatHistoryStore(fs);
}

async function runChatTurn(
	turns: readonly StoredChatTurn[],
	store: ChatHistoryStore,
	callbacks: ChatStreamCallbacks,
) {
	const service = await getAppService();
	const history: ChatMessage[] = turns.map((t) => ({
		role: t.role,
		content: t.text,
	}));

	const result = await service.chat(history, {
		onContentDelta: callbacks.onDelta,
	});

	const toolEvents = result.toolEvents.map((e) => ({
		name: e.name,
		ok: e.ok,
		detail: e.summary ?? (e.ok ? 'ok' : 'error'),
	}));

	await store.appendTurn({
		role: 'assistant',
		text: result.reply,
		tools: toolEvents.length > 0 ? toolEvents : undefined,
		created_at: new Date().toISOString(),
	});

	return {
		reply: result.reply,
		reasoning: result.reasoning ?? undefined,
		toolEvents,
		toolErrors: result.toolErrors,
	};
}

const chat = createChatController({
	loadHistory: async () => {
		const store = await getStore();
		return store.load();
	},
	sendMessage: async (message, callbacks) => {
		const store = await getStore();
		// Persist the user's message immediately before awaiting the model.
		const updatedTurns = await store.appendTurn({
			role: 'user',
			text: message,
			created_at: new Date().toISOString(),
		});
		return runChatTurn(updatedTurns, store, callbacks);
	},
	retryLastMessage: async (callbacks) => {
		const store = await getStore();
		const turns = await store.dropTrailingAssistantTurns();
		return runChatTurn(turns, store, callbacks);
	},
	clearHistory: async () => {
		const store = await getStore();
		await store.clear();
	},
});

onMounted(() => {
	void chat.load();
});
</script>

<template>
	<main class="chat-view">
		<UiPageHeader
			icon="ai"
			title="AI Chat"
			subtitle="Chat with your selected AI provider or local in-browser model."
		/>
		<div class="chat-container">
			<ChatPanel
				:messages="chat.messages.value"
				:loading="chat.loading.value"
				:sending="chat.sending.value"
				:clearing="chat.clearing.value"
				:error="chat.error.value"
				:can-retry="chat.canRetry.value"
				:show-header="true"
				title="Conversation"
				placeholder="Ask anything..."
				empty-text="Start a conversation with your configured AI model."
				voice
				fill-height
				@send="(text) => void chat.send(text)"
				@retry="() => void chat.retry()"
				@clear="() => void chat.clear()"
			/>
		</div>
	</main>
</template>

<style scoped>
.chat-view {
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
	padding: 0 var(--space-lg) var(--space-lg);
	max-width: 64rem;
	width: 100%;
	flex: 1 1 auto;
	margin: 0 auto;
	min-height: 0;
	overflow: hidden;
	box-sizing: border-box;
}

.chat-container {
	flex: 1 1 auto;
	min-height: 0;
	display: flex;
	flex-direction: column;
}
</style>
