<script setup lang="ts">
import { computed, ref } from 'vue';
import DeleteButton from '@/components/common/DeleteButton.vue';
import UiButton from '@/components/ui/UiButton.vue';

const props = defineProps<{
	data: Record<string, unknown>;
	disabled?: boolean;
	saving?: boolean;
}>();

const emit = defineEmits<{
	setEntry: [key: string, value: string];
	removeKey: [key: string];
	clear: [];
}>();

const newKey = ref('');
const newValue = ref('');

const entries = computed(() => Object.entries(props.data));

function formatValue(value: unknown): string {
	return typeof value === 'string' ? value : JSON.stringify(value);
}

function handleAddOrUpdate(): void {
	const key = newKey.value.trim();
	if (!key) {
		return;
	}
	emit('setEntry', key, newValue.value);
	newKey.value = '';
	newValue.value = '';
}

function handleEditExisting(key: string, value: unknown): void {
	newKey.value = key;
	newValue.value = formatValue(value);
}
</script>

<template>
	<div class="data-editor">
		<div class="data-header">
			<p class="help-text">
				Key-value store shared across tasks and agents in this category.
			</p>
			<DeleteButton
				label="Clear Data"
				confirm-title="Clear Category Data"
				confirm-message="Are you sure you want to clear all key-value entries for this category?"
				confirm-label="Clear Data"
				:loading="saving"
				:disabled="disabled || saving || entries.length === 0"
				@confirm="emit('clear')"
			/>
		</div>

		<p v-if="entries.length === 0" class="muted-note">No category data entries stored.</p>

		<ul v-else class="data-list">
			<li v-for="[key, value] in entries" :key="key" class="data-row">
				<div class="data-kv">
					<code class="data-key">{{ key }}</code>
					<span class="data-val">{{ formatValue(value) }}</span>
				</div>
				<div class="data-actions">
					<UiButton
						variant="secondary"
						size="sm"
						label="Edit"
						:disabled="disabled || saving"
						@click="handleEditExisting(key, value)"
					/>
					<DeleteButton
						tooltip="Delete entry"
						aria-label="Delete entry"
						confirm-title="Delete Entry"
						:confirm-message="`Delete entry &quot;${key}&quot;? This action cannot be undone.`"
						confirm-label="Delete"
						:loading="saving"
						:disabled="disabled || saving"
						@confirm="emit('removeKey', key)"
					/>
				</div>
			</li>
		</ul>

		<div class="add-entry-row">
			<input
				v-model="newKey"
				type="text"
				placeholder="Key"
				:disabled="disabled || saving"
			/>
			<input
				v-model="newValue"
				type="text"
				placeholder="Value"
				:disabled="disabled || saving"
				@keydown.enter.prevent="handleAddOrUpdate"
			/>
			<UiButton
				variant="primary"
				size="sm"
				icon="plus"
				label="Set Entry"
				:disabled="disabled || saving || !newKey.trim()"
				@click="handleAddOrUpdate"
			/>
		</div>
	</div>
</template>

<style scoped>
.data-editor {
	display: flex;
	flex-direction: column;
	gap: 0.75rem;
}

.data-header {
	display: flex;
	justify-content: space-between;
	align-items: flex-start;
	gap: 0.75rem;
	flex-wrap: wrap;
}

.help-text,
.muted-note {
	margin: 0;
	font-size: 0.85rem;
}

.muted-note {
	opacity: 0.8;
}

.data-list {
	list-style: none;
	margin: 0;
	padding: 0;
	display: flex;
	flex-direction: column;
	gap: 0.45rem;
}

.data-row {
	display: flex;
	justify-content: space-between;
	align-items: center;
	gap: 0.75rem;
	padding: 0.5rem 0.7rem;
	border: 1px solid var(--border);
	border-radius: var(--radius-md);
}

.data-kv {
	display: flex;
	align-items: baseline;
	flex-wrap: wrap;
	gap: 0.6rem;
	min-width: 0;
}

.data-val {
	font-size: 0.86rem;
	color: var(--text-h);
	word-break: break-word;
}

.data-actions {
	display: flex;
	gap: 0.35rem;
	flex-shrink: 0;
}

.add-entry-row {
	display: flex;
	gap: 0.5rem;
	flex-wrap: wrap;
}

.add-entry-row input {
	flex: 1;
	min-width: 140px;
	padding: 0.42rem 0.65rem;
	border-radius: var(--radius-md);
	border: 1px solid color-mix(in srgb, var(--border) 75%, rgba(148, 163, 184, 0.35));
	background: color-mix(in srgb, var(--code-bg) 92%, white 8%);
	color: var(--text-h);
	font: inherit;
	font-size: 0.86rem;
}

button {
	display: inline-flex;
	align-items: center;
	gap: 0.35rem;
	padding: 0.38rem 0.72rem;
	border-radius: var(--radius-md);
	border: 1px solid color-mix(in srgb, var(--border) 75%, rgba(148, 163, 184, 0.35));
	background: color-mix(in srgb, var(--code-bg) 92%, white 8%);
	color: var(--text-h);
	font: inherit;
	font-size: 0.84rem;
	cursor: pointer;
}

button:hover:not(:disabled) {
	border-color: var(--accent-border);
}

button:disabled {
	opacity: 0.45;
	cursor: default;
}

.btn-primary {
	border-color: var(--accent-border);
	background: var(--accent-bg);
	font-weight: 500;
}

.btn-danger-outline:hover:not(:disabled) {
	border-color: var(--danger);
	color: var(--danger);
}
</style>
