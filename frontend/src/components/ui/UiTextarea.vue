<script setup lang="ts">
withDefaults(
	defineProps<{
		modelValue: string;
		label?: string;
		placeholder?: string;
		rows?: number;
		disabled?: boolean;
		error?: string | null;
		id?: string;
	}>(),
	{
		label: undefined,
		placeholder: undefined,
		rows: 4,
		disabled: false,
		error: null,
		id: undefined,
	},
);

const emit = defineEmits<{
	'update:modelValue': [value: string];
}>();

function onInput(event: Event): void {
	const target = event.target as HTMLTextAreaElement | null;
	emit('update:modelValue', target?.value ?? '');
}
</script>

<template>
	<div class="ui-field">
		<label v-if="label" :for="id" class="ui-label">{{ label }}</label>
		<textarea
			:id="id"
			:value="modelValue"
			:placeholder="placeholder"
			:rows="rows"
			:disabled="disabled"
			class="ui-textarea"
			@input="onInput"
		/>
		<p v-if="error" class="ui-field-error" role="alert">{{ error }}</p>
	</div>
</template>

<style scoped>
.ui-field {
	display: flex;
	flex-direction: column;
	gap: var(--space-xs);
	text-align: left;
}

.ui-label {
	font-size: 0.85rem;
	font-weight: 500;
	color: var(--text-h);
}

.ui-textarea {
	width: 100%;
	box-sizing: border-box;
	padding: var(--space-sm) var(--space-md);
	border: 1px solid var(--input-border);
	border-radius: var(--radius-md);
	background: var(--input-bg);
	color: var(--text-h);
	font-family: var(--sans);
	font-size: 0.9rem;
	resize: vertical;
	transition: border-color 0.15s ease, box-shadow 0.15s ease, background-color 0.15s ease;
}

.ui-textarea:focus-visible {
	outline: none;
	border-color: var(--accent);
	box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 22%, transparent);
}

.ui-textarea:disabled {
	opacity: 0.55;
	cursor: default;
}

.ui-field-error {
	margin: 0;
	font-size: 0.8rem;
	color: var(--accent);
}
</style>
