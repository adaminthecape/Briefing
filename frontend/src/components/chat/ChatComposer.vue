<script setup lang="ts">
import { computed, ref } from 'vue';
import VoiceTextInput from '@/components/speech/VoiceTextInput.vue';
import UiButton from '@/components/ui/UiButton.vue';

const props = withDefaults(
	defineProps<{
		disabled?: boolean;
		sending?: boolean;
		placeholder?: string;
		voice?: boolean;
	}>(),
	{
		disabled: false,
		sending: false,
		placeholder: 'Ask the assistant or request a change...',
		voice: false,
	},
);

const emit = defineEmits<{
	send: [message: string];
}>();

const draft = ref('');
const canSend = computed(() => !props.disabled && !props.sending && draft.value.trim().length > 0);

function handleSubmit(): void {
	if (!canSend.value) {
		return;
	}
	const text = draft.value.trim();
	draft.value = '';
	emit('send', text);
}

function handleKeydown(event: KeyboardEvent): void {
	if (event.key === 'Enter' && !event.shiftKey) {
		event.preventDefault();
		handleSubmit();
	}
}
</script>

<template>
	<form class="chat-composer" @submit.prevent="handleSubmit">
		<VoiceTextInput
			v-model="draft"
			class="composer-input-wrap"
			:rows="2"
			:placeholder="placeholder"
			:disabled="disabled || sending"
			:voice="voice"
			aria-label="Chat message"
			@keydown="handleKeydown"
		/>
		<UiButton
			type="submit"
			variant="primary"
			size="sm"
			icon="send"
			:label="sending ? 'Sending...' : 'Send'"
			:disabled="!canSend"
			tooltip="Send message (Enter)"
			class="composer-send"
		/>
	</form>
</template>

<style scoped>
.chat-composer {
	display: flex;
	align-items: flex-end;
	gap: 0.5rem;
}

.composer-input-wrap {
	flex: 1;
	min-width: 0;
}

.composer-input-wrap :deep(.voice-textarea) {
	min-height: 2.6rem;
	max-height: 140px;
}

.composer-send {
	display: inline-flex;
	align-items: center;
	gap: 0.35rem;
	padding: 0.5rem 0.9rem;
	border-radius: var(--radius-md);
	border: 1px solid var(--accent-border);
	background: var(--accent-bg);
	color: var(--text-h);
	font: inherit;
	font-size: 0.88rem;
	font-weight: 500;
	cursor: pointer;
	flex-shrink: 0;
}

.composer-send:hover:not(:disabled) {
	border-color: var(--accent);
}

.composer-send:disabled {
	opacity: 0.5;
	cursor: not-allowed;
}
</style>
