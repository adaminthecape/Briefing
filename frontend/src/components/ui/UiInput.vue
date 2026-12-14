<script setup lang="ts">
withDefaults(
	defineProps<{
		modelValue: string | number;
		label?: string;
		type?: string;
		placeholder?: string;
		disabled?: boolean;
		required?: boolean;
		error?: string | null;
		id?: string;
	}>(),
	{
		label: undefined,
		type: 'text',
		placeholder: undefined,
		disabled: false,
		required: false,
		error: null,
		id: undefined,
	},
);

const emit = defineEmits<{
	'update:modelValue': [value: string];
}>();

function onInput(event: Event): void {
	const target = event.target as HTMLInputElement | null;
	emit('update:modelValue', target?.value ?? '');
}
</script>

<template>
	<div class="ui-field">
		<label v-if="label" :for="id" class="ui-label">{{ label }}</label>
		<input
			:id="id"
			:type="type"
			:value="modelValue"
			:placeholder="placeholder"
			:disabled="disabled"
			:required="required"
			class="ui-input"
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

.ui-input {
	width: 100%;
	box-sizing: border-box;
	padding: var(--space-sm) var(--space-md);
	border: 1px solid var(--input-border);
	border-radius: var(--radius-md);
	background: var(--input-bg);
	color: var(--text-h);
	font-family: var(--sans);
	font-size: 0.9rem;
	transition: border-color 0.15s ease, box-shadow 0.15s ease, background-color 0.15s ease;
}

.ui-input:focus-visible {
	outline: none;
	border-color: var(--accent);
	box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 22%, transparent);
}

.ui-input:disabled {
	opacity: 0.55;
	cursor: default;
}

.ui-field-error {
	margin: 0;
	font-size: 0.8rem;
	color: var(--accent);
}
</style>
