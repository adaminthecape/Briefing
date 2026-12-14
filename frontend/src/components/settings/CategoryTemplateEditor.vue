<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import AppIcon from '@/components/common/AppIcon.vue';
import DeleteButton from '@/components/common/DeleteButton.vue';
import UiButton from '@/components/ui/UiButton.vue';

const props = defineProps<{
	template: string;
	disabled?: boolean;
	saving?: boolean;
	saved?: boolean;
}>();

const emit = defineEmits<{
	save: [template: string];
	clear: [];
}>();

const draft = ref('');

watch(
	() => props.template,
	(next) => {
		draft.value = next;
	},
	{ immediate: true },
);

const isDirty = computed(() => draft.value !== props.template);

function handleSave(): void {
	emit('save', draft.value);
}

function handleReset(): void {
	draft.value = props.template;
}
</script>

<template>
	<div class="template-editor">
		<p class="help-text">
			Markdown template copied into new task instances and notes created in this category.
		</p>

		<textarea
			v-model="draft"
			class="template-input"
			rows="7"
			placeholder="## Checklist&#10;- [ ] First step&#10;&#10;## Notes&#10;"
			:disabled="disabled || saving"
		/>

		<div class="template-actions">
			<div class="left-actions">
				<UiButton
					variant="primary"
					size="sm"
					icon="save"
					:label="saving ? 'Saving...' : 'Save Template'"
					:disabled="disabled || saving || !isDirty"
					@click="handleSave"
				/>
				<UiButton
					variant="secondary"
					size="sm"
					icon="reset"
					label="Reset"
					:disabled="disabled || saving || !isDirty"
					@click="handleReset"
				/>
				<span v-if="saved && !isDirty" class="saved-indicator">
					<AppIcon name="check" />
					<span>Saved</span>
				</span>
			</div>

			<DeleteButton
				label="Clear Template"
				confirm-title="Clear Category Template"
				confirm-message="Are you sure you want to clear the Markdown template for this category? Existing task instances will not be affected."
				confirm-label="Clear Template"
				:loading="saving"
				:disabled="disabled || saving || !template"
				@confirm="emit('clear')"
			/>
		</div>
	</div>
</template>

<style scoped>
.template-editor {
	display: flex;
	flex-direction: column;
	gap: 0.75rem;
}

.help-text {
	margin: 0;
	font-size: 0.85rem;
}

.template-input {
	width: 100%;
	box-sizing: border-box;
	padding: 0.6rem 0.75rem;
	border-radius: var(--radius-md);
	border: 1px solid var(--input-border);
	background: var(--input-bg);
	color: var(--text-h);
	font-family: var(--mono);
	font-size: 0.86rem;
	line-height: 1.45;
	resize: vertical;
}

.template-input:focus {
	outline: 2px solid var(--accent);
	outline-offset: 1px;
}

.template-actions {
	display: flex;
	justify-content: space-between;
	align-items: center;
	gap: 0.75rem;
	flex-wrap: wrap;
}

.left-actions {
	display: flex;
	align-items: center;
	gap: 0.5rem;
	flex-wrap: wrap;
}

.saved-indicator {
	display: inline-flex;
	align-items: center;
	gap: 0.35rem;
	font-size: 0.85rem;
	color: var(--accent);
	font-weight: 500;
}

button {
	display: inline-flex;
	align-items: center;
	gap: 0.35rem;
	padding: 0.42rem 0.78rem;
	border-radius: var(--radius-md);
	border: 1px solid var(--border);
	background: var(--bg);
	color: var(--text-h);
	font: inherit;
	font-size: 0.85rem;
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
