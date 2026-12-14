<script setup lang="ts">
import { ref } from 'vue';
import type { ChatThreadMeta } from '@core/chat/threads.js';
import UiButton from '@/components/ui/UiButton.vue';
import UiInput from '@/components/ui/UiInput.vue';

const props = withDefaults(
	defineProps<{
		threads: readonly ChatThreadMeta[];
		activeThreadId: string | null;
		disabled?: boolean;
		showClose?: boolean;
	}>(),
	{
		disabled: false,
		showClose: false,
	},
);

const emit = defineEmits<{
	create: [];
	select: [id: string];
	rename: [id: string, title: string];
	delete: [id: string];
	close: [];
}>();

const editingId = ref<string | null>(null);
const editTitle = ref('');

function startRename(thread: ChatThreadMeta): void {
	editingId.value = thread.id;
	editTitle.value = thread.title;
}

function cancelRename(): void {
	editingId.value = null;
	editTitle.value = '';
}

function submitRename(id: string): void {
	const trimmed = editTitle.value.trim();
	editingId.value = null;
	if (trimmed) {
		emit('rename', id, trimmed);
	}
}
</script>

<template>
	<aside class="chat-thread-list" aria-label="Conversations">
		<div class="thread-list-header">
			<span class="thread-list-title">Conversations</span>
			<div class="thread-header-actions">
				<UiButton
					variant="primary"
					size="xs"
					icon="plus"
					label="New"
					:disabled="disabled"
					tooltip="Start a new conversation"
					@click="emit('create')"
				/>
				<UiButton
					v-if="showClose"
					variant="ghost"
					size="xs"
					icon="close"
					aria-label="Close conversations"
					@click="emit('close')"
				/>
			</div>
		</div>
		<div class="thread-items" role="list">
			<div
				v-for="thread in threads"
				:key="thread.id"
				class="thread-item"
				:class="{ active: thread.id === activeThreadId }"
				role="listitem"
			>
				<template v-if="editingId === thread.id">
					<form class="thread-rename-form" @submit.prevent="submitRename(thread.id)">
						<UiInput
							v-model="editTitle"
							aria-label="Conversation title"
							@keydown.escape="cancelRename"
						/>
						<div class="thread-rename-actions">
							<UiButton type="submit" variant="primary" size="xs" icon="check" aria-label="Save title" />
							<UiButton variant="ghost" size="xs" icon="close" aria-label="Cancel rename" @click="cancelRename" />
						</div>
					</form>
				</template>
				<template v-else>
					<UiButton
						variant="ghost"
						size="xs"
						align="start"
						block
						:active="thread.id === activeThreadId"
						:label="thread.title"
						:disabled="disabled"
						class="thread-select-btn"
						@click="emit('select', thread.id)"
					/>
					<div class="thread-item-actions">
						<UiButton
							variant="ghost"
							size="xs"
							icon="edit"
							aria-label="Rename conversation"
							tooltip="Rename"
							:disabled="disabled"
							@click="startRename(thread)"
						/>
						<UiButton
							variant="ghost"
							size="xs"
							icon="trash"
							aria-label="Delete conversation"
							tooltip="Delete"
							:disabled="disabled"
							@click="emit('delete', thread.id)"
						/>
					</div>
				</template>
			</div>
		</div>
	</aside>
</template>

<style scoped>
.chat-thread-list {
	display: flex;
	flex-direction: column;
	gap: var(--space-sm);
	width: 15rem;
	flex-shrink: 0;
	padding: var(--space-sm);
	border: 1px solid var(--border);
	border-radius: var(--radius-md);
	background: var(--code-bg);
	min-height: 0;
}

.thread-list-header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: var(--space-xs);
}

.thread-list-title {
	font-size: 0.8rem;
	font-weight: 600;
	color: var(--text-h);
}

.thread-header-actions {
	display: flex;
	align-items: center;
	gap: var(--space-xs);
}

.thread-items {
	display: flex;
	flex-direction: column;
	gap: 0.25rem;
	overflow-y: auto;
	min-height: 0;
	flex: 1;
}

.thread-item {
	display: flex;
	align-items: center;
	gap: 0.2rem;
	border-radius: var(--radius-sm);
}

.thread-select-btn {
	flex: 1;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.thread-item-actions {
	display: flex;
	align-items: center;
	opacity: 0;
	transition: opacity 0.15s ease;
}

.thread-item:hover .thread-item-actions,
.thread-item:focus-within .thread-item-actions,
.thread-item.active .thread-item-actions {
	opacity: 1;
}

.thread-rename-form {
	display: flex;
	flex-direction: column;
	gap: 0.25rem;
	width: 100%;
	padding: 0.2rem;
}

.thread-rename-actions {
	display: flex;
	justify-content: flex-end;
	gap: 0.2rem;
}

@media (max-width: 768px) {
	.chat-thread-list {
		width: min(18rem, 85vw);
		height: 100%;
		border-radius: var(--radius-md) 0 0 var(--radius-md);
		box-shadow: var(--shadow);
	}
}
</style>
