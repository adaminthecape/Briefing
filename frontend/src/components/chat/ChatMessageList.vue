<script setup lang="ts">
import { nextTick, onMounted, ref, watch, type DeepReadonly } from 'vue';
import ChatMessage from '@/components/chat/ChatMessage.vue';
import UiButton from '@/components/ui/UiButton.vue';
import type { ChatMessageItem } from '@/state/chatState.js';

const props = withDefaults(
	defineProps<{
		messages: readonly DeepReadonly<ChatMessageItem>[];
		loading?: boolean;
		emptyText?: string;
		fillHeight?: boolean;
		canEdit?: boolean;
		canRegenerate?: boolean;
		showCopy?: boolean;
		showSpeak?: boolean;
		disabled?: boolean;
		starterPrompts?: readonly string[];
	}>(),
	{
		loading: false,
		emptyText: 'No messages yet. Ask a question or request an update below.',
		fillHeight: false,
		canEdit: false,
		canRegenerate: false,
		showCopy: true,
		showSpeak: true,
		disabled: false,
		starterPrompts: () => [],
	},
);

const emit = defineEmits<{
	editMessage: [id: string, text: string];
	regenerateFrom: [id: string];
	selectPrompt: [prompt: string];
}>();

const listRef = ref<HTMLElement | null>(null);
const showScrollBottom = ref(false);

function isNearBottom(el: HTMLElement): boolean {
	return el.scrollHeight - el.scrollTop - el.clientHeight < 80;
}

function handleScroll(): void {
	const el = listRef.value;
	if (!el) {
		showScrollBottom.value = false;
		return;
	}
	showScrollBottom.value = !isNearBottom(el);
}

async function scrollToBottom(): Promise<void> {
	await nextTick();
	const el = listRef.value;
	if (!el) {
		return;
	}
	el.scrollTop = el.scrollHeight;
	showScrollBottom.value = false;
}

watch(
	() => [props.messages.length, props.loading] as const,
	([, isLoading]) => {
		if (!isLoading) {
			void scrollToBottom();
		}
	},
	{ immediate: true },
);

onMounted(() => {
	if (!props.loading) {
		void scrollToBottom();
	}
});

watch(
	() => {
		const last = props.messages[props.messages.length - 1];
		return last ? `${last.id}:${last.text.length}:${last.reasoning?.length ?? 0}` : '';
	},
	() => {
		const el = listRef.value;
		if (el && isNearBottom(el)) {
			void scrollToBottom();
		}
	},
);
</script>

<template>
	<div class="chat-message-list-wrap" :class="{ 'fill-height': fillHeight }">
		<div
			ref="listRef"
			class="chat-message-list"
			:class="{ 'fill-height': fillHeight }"
			role="log"
			aria-live="polite"
			@scroll="handleScroll"
		>
			<p v-if="loading" class="list-status">Loading chat history...</p>
			<div v-else-if="messages.length === 0" class="empty-state">
				<p class="list-status">{{ emptyText }}</p>
				<div v-if="starterPrompts.length > 0" class="starter-prompts">
					<UiButton
						v-for="prompt in starterPrompts"
						:key="prompt"
						variant="secondary"
						size="xs"
						:label="prompt"
						:disabled="disabled"
						@click="emit('selectPrompt', prompt)"
					/>
				</div>
			</div>
			<template v-else>
				<ChatMessage
					v-for="msg in messages"
					:key="msg.id"
					:message="msg"
					:can-edit="canEdit"
					:can-regenerate="canRegenerate"
					:show-copy="showCopy"
					:show-speak="showSpeak"
					:disabled="disabled"
					@edit="(id, text) => emit('editMessage', id, text)"
					@regenerate="(id) => emit('regenerateFrom', id)"
				/>
			</template>
		</div>
		<div v-if="showScrollBottom && messages.length > 0" class="jump-bottom-wrap">
			<UiButton
				variant="secondary"
				size="xs"
				icon="arrow-down"
				label="Latest"
				tooltip="Jump to bottom"
				class="jump-bottom-btn"
				@click="void scrollToBottom()"
			/>
		</div>
	</div>
</template>

<style scoped>
.chat-message-list-wrap {
	position: relative;
	display: flex;
	flex-direction: column;
}

.chat-message-list-wrap.fill-height {
	flex: 1;
	min-height: 0;
}

.chat-message-list {
	display: flex;
	flex-direction: column;
	gap: 0.65rem;
	min-height: 180px;
	max-height: 420px;
	overflow-y: auto;
	padding: 0.75rem;
	border: 1px solid var(--border);
	border-radius: var(--radius-md);
	background: var(--code-bg);
}

.chat-message-list.fill-height {
	flex: 1;
	min-height: 180px;
	max-height: none;
}

.empty-state {
	margin: auto 0;
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: var(--space-md);
	padding: var(--space-md);
}

.list-status {
	margin: auto 0;
	text-align: center;
	font-size: 0.88rem;
	color: var(--text);
	opacity: 0.75;
}

.starter-prompts {
	display: flex;
	flex-wrap: wrap;
	justify-content: center;
	gap: var(--space-xs);
	max-width: 34rem;
}

.jump-bottom-wrap {
	position: absolute;
	right: 1rem;
	bottom: 0.75rem;
	z-index: 2;
}

.jump-bottom-btn {
	box-shadow: 0 2px 8px rgba(0, 0, 0, 0.16);
}
</style>
