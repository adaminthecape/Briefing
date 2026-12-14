<script setup lang="ts">
import { computed, ref } from 'vue';
import VoiceTextInput from '@/components/speech/VoiceTextInput.vue';
import UiButton from '@/components/ui/UiButton.vue';
import { useSttState } from '@/state/sttState.js';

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
		placeholder: 'Ask anything...',
		voice: false,
	},
);

const emit = defineEmits<{
	send: [message: string];
	stop: [];
}>();

const { state: sttState } = useSttState();
const draft = ref('');
const hasText = computed(() => draft.value.trim().length > 0);
const canSend = computed(() => !props.disabled && !props.sending && hasText.value);
const showInlineSend = computed(
	() => props.sending || hasText.value || !props.voice || !sttState.speechEnabled,
);

function handleSubmit(): void {
	if (!canSend.value) {
		return;
	}
	const text = draft.value.trim();
	draft.value = '';
	emit('send', text);
}

function handleKeydown(event: KeyboardEvent): void {
	if (event.key === 'Escape' && props.sending) {
		event.preventDefault();
		emit('stop');
		return;
	}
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
			:rows="1"
			:placeholder="sending ? 'Generating response... (you can keep typing)' : placeholder"
			:disabled="disabled"
			:voice="voice"
			:hide-voice-button="showInlineSend"
			aria-label="Chat message"
			@keydown="handleKeydown"
		>
			<template v-if="showInlineSend" #action>
				<UiButton
					v-if="sending"
					type="button"
					variant="danger"
					size="xs"
					icon="stop"
					aria-label="Stop generating"
					tooltip="Stop generating (Esc)"
					class="composer-inline-btn"
					@click="emit('stop')"
				/>
				<UiButton
					v-else
					type="submit"
					variant="primary"
					size="xs"
					icon="arrow-up"
					aria-label="Send message"
					tooltip="Send message (Enter)"
					:disabled="!canSend"
					class="composer-inline-btn"
				/>
			</template>
		</VoiceTextInput>
	</form>
</template>

<style scoped>
.chat-composer {
	display: flex;
	align-items: flex-end;
	width: 100%;
}

.composer-input-wrap {
	flex: 1;
	min-width: 0;
}

.composer-input-wrap :deep(.voice-textarea) {
	min-height: 2.5rem;
	max-height: 120px;
	padding-top: 0.55rem;
	padding-bottom: 0.55rem;
	padding-right: 2.75rem;
	resize: none;
}

.composer-input-wrap :deep(.mic-btn-wrap) {
	right: 0.45rem;
	bottom: 0.375rem;
}

.composer-inline-btn {
	width: 1.75rem;
	height: 1.75rem;
	padding: 0;
	border-radius: var(--radius-pill);
	justify-content: center;
}
</style>
