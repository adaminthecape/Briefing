<script setup lang="ts">
import { computed, ref, type DeepReadonly } from 'vue';
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';
import ErrorBanner from '@/components/common/ErrorBanner.vue';
import ChatComposer from '@/components/chat/ChatComposer.vue';
import ChatMessageList from '@/components/chat/ChatMessageList.vue';
import UiActionMenu, { type ActionMenuItem } from '@/components/ui/UiActionMenu.vue';
import UiBadge from '@/components/ui/UiBadge.vue';
import UiButton from '@/components/ui/UiButton.vue';
import type { ChatMessageItem } from '@/state/chatState.js';

const props = withDefaults(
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
		showSystemPrompt?: boolean;
		hasSystemPrompt?: boolean;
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
		showSystemPrompt: false,
		hasSystemPrompt: false,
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
	openSystemPrompt: [];
	editMessage: [id: string, text: string];
	regenerateFrom: [id: string];
	'update:toolsEnabled': [enabled: boolean];
}>();

const clearConfirmOpen = ref(false);

const overflowActions = computed<ActionMenuItem[]>(() => {
	const busy = props.sending || props.clearing || props.loading;
	const items: ActionMenuItem[] = [];
	if (props.showSystemPrompt) {
		items.push({
			id: 'system-prompt',
			label: props.hasSystemPrompt ? 'System Prompt (On)' : 'System Prompt',
			icon: 'cog',
			disabled: busy,
			onClick: () => emit('openSystemPrompt'),
		});
	}
	if (props.canRetry && props.messages.length > 0) {
		items.push({
			id: 'retry',
			label: 'Retry Last Message',
			icon: 'reset',
			disabled: busy,
			onClick: () => emit('retry'),
		});
	}
	if (props.messages.length > 0) {
		items.push({
			id: 'clear',
			label: props.clearing ? 'Clearing...' : 'Clear Chat',
			icon: 'trash',
			variant: 'danger',
			disabled: busy,
			onClick: () => {
				clearConfirmOpen.value = true;
			},
		});
	}
	return items;
});

function handleConfirmClear(): void {
	clearConfirmOpen.value = false;
	emit('clear');
}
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
				<UiActionMenu
					v-if="overflowActions.length > 0"
					:actions="overflowActions"
					label=""
					icon="bars"
					variant="ghost"
					size="xs"
					aria-label="Conversation actions"
				/>
			</div>
		</div>

		<slot name="subheader" />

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

		<ConfirmDialog
			:open="clearConfirmOpen"
			title="Clear Chat History"
			message="Are you sure you want to clear the chat history? This action cannot be undone."
			confirm-label="Clear"
			destructive
			:loading="clearing"
			@confirm="handleConfirmClear"
			@cancel="clearConfirmOpen = false"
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
}

.chat-panel-title-wrap {
	display: flex;
	align-items: center;
	gap: var(--space-xs);
	min-width: 0;
	flex: 1;
}

.chat-panel-title {
	font-size: 0.85rem;
	font-weight: 600;
	color: var(--text-h);
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.chat-model-badge {
	font-family: var(--mono);
	max-width: 12rem;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.chat-panel-actions {
	display: flex;
	align-items: center;
	gap: var(--space-xs);
	flex-shrink: 0;
}
</style>
