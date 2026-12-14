<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import ErrorBanner from '@/components/common/ErrorBanner.vue';
import UiButton from '@/components/ui/UiButton.vue';
import { useSttState } from '@/state/sttState.js';

const props = withDefaults(
	defineProps<{
		modelValue: string;
		voice?: boolean;
		label?: string;
		placeholder?: string;
		rows?: number;
		disabled?: boolean;
		error?: string | null;
		id?: string;
		ariaLabel?: string;
		hideVoiceButton?: boolean;
	}>(),
	{
		voice: false,
		label: undefined,
		placeholder: undefined,
		rows: 4,
		disabled: false,
		error: null,
		id: undefined,
		ariaLabel: undefined,
		hideVoiceButton: false,
	},
);

const emit = defineEmits<{
	'update:modelValue': [value: string];
	keydown: [event: KeyboardEvent];
}>();

const textareaRef = ref<HTMLTextAreaElement | null>(null);
const isRecordingHere = ref(false);

const {
	state: sttState,
	loadSttSettings,
	startRecording,
	stopAndTranscribe,
	cancelRecording,
} = useSttState();

const showVoiceButton = computed(() => props.voice && sttState.speechEnabled && !props.hideVoiceButton);
const isRecording = computed(() => isRecordingHere.value && sttState.phase === 'recording');
const isTranscribing = computed(() => isRecordingHere.value && sttState.phase === 'transcribing');
const isBusyElsewhere = computed(() => !isRecordingHere.value && sttState.phase !== 'idle');

const micButtonLabel = computed(() => {
	if (isRecording.value) return 'Stop recording';
	if (isTranscribing.value) return 'Transcribing';
	return 'Start recording';
});

const displayedError = computed(() => props.error ?? (showVoiceButton.value ? sttState.error : null));

function focus(): void {
	textareaRef.value?.focus();
}

defineExpose({ focus });

function onInput(event: Event): void {
	const target = event.target as HTMLTextAreaElement | null;
	emit('update:modelValue', target?.value ?? '');
}

async function handleToggleRecord(): Promise<void> {
	if (props.disabled || isTranscribing.value || isBusyElsewhere.value) {
		return;
	}

	if (isRecording.value) {
		const text = await stopAndTranscribe();
		isRecordingHere.value = false;
		if (text !== null) {
			const trimmed = text.trim();
			if (trimmed) {
				const next = props.modelValue.trim()
					? `${props.modelValue.trimEnd()}\n${trimmed}`
					: trimmed;
				emit('update:modelValue', next);
			}
		}
		focus();
		return;
	}

	if (sttState.phase === 'idle') {
		isRecordingHere.value = true;
		await startRecording();
		if (!isRecording.value) {
			isRecordingHere.value = false;
		}
	}
}

watch(
	() => props.disabled,
	(isDisabled) => {
		if (isDisabled && isRecordingHere.value) {
			cancelRecording();
			isRecordingHere.value = false;
		}
	},
);

onMounted(() => {
	if (props.voice) {
		void loadSttSettings();
	}
});

onUnmounted(() => {
	if (isRecordingHere.value) {
		cancelRecording();
		isRecordingHere.value = false;
	}
});
</script>

<template>
	<div class="voice-input-field">
		<label v-if="label" :for="id" class="voice-input-label">{{ label }}</label>
		<ErrorBanner v-if="displayedError" :message="displayedError" />
		<div class="voice-input-wrap">
			<textarea
				:id="id"
				ref="textareaRef"
				:value="modelValue"
				:placeholder="placeholder"
				:rows="rows"
				:disabled="disabled"
				:aria-label="ariaLabel"
				class="voice-textarea"
				:class="{ 'has-voice-btn': showVoiceButton || Boolean($slots.action) }"
				@input="onInput"
				@keydown="emit('keydown', $event)"
			/>
			<div v-if="showVoiceButton" class="mic-btn-wrap">
				<UiButton
					variant="ghost"
					size="xs"
					icon="mic"
					class="mic-btn"
					:class="{ recording: isRecording, transcribing: isTranscribing }"
					:disabled="disabled || isTranscribing || isBusyElsewhere"
					:aria-label="micButtonLabel"
					:aria-pressed="isRecording"
					:tooltip="micButtonLabel"
					@click="handleToggleRecord"
				/>
			</div>
			<div v-else-if="$slots.action" class="mic-btn-wrap">
				<slot name="action" />
			</div>
		</div>
	</div>
</template>

<style scoped>
.voice-input-field {
	display: flex;
	flex-direction: column;
	gap: var(--space-xs);
	text-align: left;
	min-width: 0;
}

.voice-input-label {
	font-size: 0.85rem;
	font-weight: 500;
	color: var(--text-h);
}

.voice-input-wrap {
	position: relative;
	display: flex;
	width: 100%;
}

.voice-textarea {
	width: 100%;
	box-sizing: border-box;
	padding: var(--space-sm) var(--space-md);
	border: 1px solid var(--input-border);
	border-radius: var(--radius-md);
	background: var(--input-bg);
	color: var(--text-h);
	font-family: var(--sans);
	font-size: 0.9rem;
	line-height: 1.4;
	resize: vertical;
	transition: border-color 0.15s ease, box-shadow 0.15s ease, background-color 0.15s ease;
}

.voice-textarea.has-voice-btn {
	padding-right: 2.5rem;
}

.voice-textarea:focus-visible {
	outline: none;
	border-color: var(--accent);
	box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 22%, transparent);
}

.voice-textarea:disabled {
	opacity: 0.55;
	cursor: default;
}

.mic-btn-wrap {
	position: absolute;
	right: 0.5rem;
	bottom: 0.5rem;
	display: inline-flex;
	z-index: 1;
}

.mic-btn-wrap :deep(.ui-btn.mic-btn) {
	width: 1.75rem;
	height: 1.75rem;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	padding: 0;
	border-radius: var(--radius-pill);
	border: 1px solid var(--border);
	background: var(--code-bg);
	color: var(--text);
	font-size: 0.8rem;
	cursor: pointer;
	transition:
		background-color 0.15s ease,
		border-color 0.15s ease,
		color 0.15s ease,
		box-shadow 0.15s ease;
}

.mic-btn-wrap :deep(.ui-btn.mic-btn:hover:not(:disabled)) {
	color: var(--text-h);
	border-color: var(--text);
}

.mic-btn-wrap :deep(.ui-btn.mic-btn.recording) {
	border-color: #ef4444;
	background: #ef4444;
	color: #ffffff;
	animation: mic-pulse 1.25s ease-in-out infinite;
}

.mic-btn-wrap :deep(.ui-btn.mic-btn.transcribing) {
	opacity: 0.7;
	cursor: wait;
}

.mic-btn-wrap :deep(.ui-btn.mic-btn:disabled:not(.transcribing)) {
	opacity: 0.45;
	cursor: not-allowed;
}

@keyframes mic-pulse {
	0%,
	100% {
		box-shadow: 0 0 0 0 rgba(239, 68, 68, 0.55);
		transform: scale(1);
	}
	50% {
		box-shadow: 0 0 0 6px rgba(239, 68, 68, 0);
		transform: scale(1.06);
	}
}
</style>
