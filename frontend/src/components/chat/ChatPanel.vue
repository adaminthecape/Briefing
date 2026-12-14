<script setup lang="ts">
import type { DeepReadonly } from 'vue';
import DeleteButton from '@/components/common/DeleteButton.vue';
import ErrorBanner from '@/components/common/ErrorBanner.vue';
import ChatComposer from '@/components/chat/ChatComposer.vue';
import ChatMessageList from '@/components/chat/ChatMessageList.vue';
import UiBadge from '@/components/ui/UiBadge.vue';
import UiButton from '@/components/ui/UiButton.vue';
import type { ChatMessageItem } from '@/state/chatState.js';

withDefaults(
	defineProps<{
		messages: readonly DeepReadonly<ChatMessageItem>[];
		loading?: boolean;
		sending?: boolean;
		clearing?: boolean;
		error?: string | null;
		title?: string;
		modelLabel?: string | null;
		showHeader?: boolean;
		placeholder?: string;
		emptyText?: string;
		voice?: boolean;
		fillHeight?: boolean;
		showToolsToggle?: boolean;
		toolsEnabled?: boolean;
		canRetry?: boolean;
		canEdit?: boolean;
		canRegenerate?: boolean;
		showCopy?: boolean;
		showSpeak?: boolean;
		starterPrompts?: readonly string[];
	}>(),
	{
		loading: false,
		sending: false,
		clearing: false,
		error: null,
		title: 'Chat',
		modelLabel: null,
		showHeader: true,
		placeholder: undefined,
		emptyText: undefined,
		voice: false,
		fillHeight: false,
		showToolsToggle: false,
		toolsEnabled: false,
		canRetry: false,
		canEdit: false,
		canRegenerate: false,
		showCopy: true,
		showSpeak: true,
		starterPrompts: () => [],
	},
);

const emit = defineEmits<{
	send: [message: string];
	stop: [];
	retry: [];
	clear: [];
	editMessage: [id: string, text: string];
	regenerateFrom: [id: string];
	'update:toolsEnabled': [enabled: boolean];
}>();
</script>

<template>
	<div class="chat-panel">
		<div v-if="showHeader" class="chat-panel-header">
			<div class="chat-panel-title-wrap">
				<span class="chat-panel-title">{{ title }}</span>
				<UiBadge v-if="modelLabel" class="chat-model-badge">{{ modelLabel }}</UiBadge>
				<slot name="header-meta" />
			</div>
			<div class="chat-panel-actions">
				<slot name="header-actions" />
				<UiButton
					v-if="showToolsToggle"
					:variant="toolsEnabled ? 'secondary' : 'ghost'"
					size="xs"
					icon="plug"
					:active="toolsEnabled"
					:label="toolsEnabled ? 'Tools: On' : 'Tools: Off'"
					:disabled="sending || clearing || loading"
					:aria-pressed="toolsEnabled"
					tooltip="Allow assistant to modify this task with tools (turn off for plain Q&A)"
					@click="emit('update:toolsEnabled', !toolsEnabled)"
				/>
				<UiButton
					v-if="canRetry && messages.length > 0"
					variant="ghost"
					size="xs"
					icon="reset"
					label="Retry"
					:disabled="sending || clearing || loading"
					tooltip="Retry latest message"
					@click="emit('retry')"
				/>
				<DeleteButton
					v-if="messages.length > 0"
					size="xs"
					:label="clearing ? 'Clearing...' : 'Clear'"
					:loading="clearing"
					:disabled="sending || clearing || loading"
					tooltip="Clear chat history"
					confirm-title="Clear Chat History"
					confirm-message="Are you sure you want to clear the chat history? This action cannot be undone."
					confirm-label="Clear"
					@confirm="emit('clear')"
				/>
			</div>
		</div>

		<ErrorBanner :message="error" />

		<ChatMessageList
			:messages="messages"
			:loading="loading"
			:empty-text="emptyText"
			:fill-height="fillHeight"
			:can-edit="canEdit"
			:can-regenerate="canRegenerate"
			:show-copy="showCopy"
			:show-speak="showSpeak"
			:disabled="sending || clearing || loading"
			:starter-prompts="starterPrompts"
			@edit-message="(id, text) => emit('editMessage', id, text)"
			@regenerate-from="(id) => emit('regenerateFrom', id)"
			@select-prompt="(prompt) => emit('send', prompt)"
		/>

		<ChatComposer
			:disabled="loading || clearing"
			:sending="sending"
			:placeholder="placeholder"
			:voice="voice"
			@send="emit('send', $event)"
			@stop="emit('stop')"
		/>
	</div>
</template>

<style scoped>
.chat-panel {
	display: flex;
	flex-direction: column;
	gap: 0.65rem;
	flex: 1;
	min-height: 0;
}

.chat-panel-header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 0.5rem;
	flex-wrap: wrap;
}

.chat-panel-title-wrap {
	display: flex;
	align-items: center;
	gap: var(--space-xs);
	min-width: 0;
	flex-wrap: wrap;
}

.chat-panel-title {
	font-size: 0.85rem;
	font-weight: 600;
	color: var(--text-h);
}

.chat-model-badge {
	font-family: var(--mono);
}

.chat-panel-actions {
	display: flex;
	align-items: center;
	gap: var(--space-xs);
	flex-wrap: wrap;
}
</style>
