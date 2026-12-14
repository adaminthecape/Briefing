<script setup lang="ts">
import type { SttModelInfo } from '@core/ports.js';
import type { SttPhase } from '@/state/sttState.js';
import { isAndroidPlatform } from '@/services/nativeStt.js';
import { canOpenLocalFolder, isTauriRuntime } from '@/services/platform.js';
import ErrorBanner from '@/components/common/ErrorBanner.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiHeading from '@/components/ui/UiHeading.vue';

const props = withDefaults(
	defineProps<{
		speechEnabled: boolean;
		selectedModel: string;
		models: SttModelInfo[];
		phase: SttPhase;
		loading: boolean;
		error: string | null;
		lastTranscript: string;
		isAndroid?: boolean;
	}>(),
	{
		isAndroid: () => isAndroidPlatform(),
	},
);

const isTauri = isTauriRuntime();
const supportsLocalFolder = canOpenLocalFolder();

const emit = defineEmits<{
	'toggle-speech': [enabled: boolean];
	'select-model': [modelId: string];
	reload: [];
	'open-folder': [];
	'toggle-test-record': [];
}>();

function formatSize(bytes?: number): string {
	if (!bytes) return '';
	const mb = bytes / (1024 * 1024);
	return ` (${mb.toFixed(1)} MB)`;
}

function handleToggleSpeech(event: Event): void {
	const checked = (event.target as HTMLInputElement).checked;
	emit('toggle-speech', checked);
}

function handleModelChange(event: Event): void {
	const value = (event.target as HTMLSelectElement).value;
	if (value) {
		emit('select-model', value);
	}
}
</script>

<template>
	<UiCard padding="md" class="stt-card" aria-labelledby="stt-settings-heading">
		<div class="stt-header">
			<div>
				<UiHeading id="stt-settings-heading" :level="2">
					{{ props.isAndroid ? 'Speech-to-Text (Android)' : 'Speech-to-Text (Whisper)' }}
				</UiHeading>
				<p v-if="props.isAndroid" class="subtitle">
					Uses Android's built-in SpeechRecognizer for voice dictation. Enable speech features and test microphone input.
				</p>
				<p v-else-if="isTauri" class="subtitle">
					Select a Whisper model from <code>models/whisper/</code> in your app data folder and test microphone input.
				</p>
				<p v-else class="subtitle">
					Enable in-browser Whisper voice dictation, choose a model, and test microphone input.
				</p>
			</div>
			<div v-if="!props.isAndroid" class="stt-actions">
				<UiButton
					v-if="supportsLocalFolder"
					variant="secondary"
					size="sm"
					label="Open Folder"
					:disabled="props.loading"
					@click="emit('open-folder')"
				/>
				<UiButton
					variant="secondary"
					size="sm"
					label="Refresh Models"
					:disabled="props.loading"
					@click="emit('reload')"
				/>
			</div>
		</div>

		<ErrorBanner :message="props.error" />

		<label class="toggle-row">
			<input
				type="checkbox"
				:checked="props.speechEnabled"
				:disabled="props.loading"
				@change="handleToggleSpeech"
			/>
			<span>Enable speech features</span>
		</label>

		<div v-if="!props.isAndroid" class="model-row">
			<label for="stt-model-select">Voice Model</label>
			<select
				id="stt-model-select"
				:value="props.selectedModel"
				:disabled="!props.speechEnabled || props.loading || props.models.length === 0"
				@change="handleModelChange"
			>
				<option v-if="props.models.length === 0" value="">
					No models available
				</option>
				<option v-else-if="!props.selectedModel" value="">
					Auto (default)
				</option>
				<option v-for="model in props.models" :key="model.id" :value="model.id">
					{{ model.name }}{{ formatSize(model.sizeBytes) }}
				</option>
			</select>
		</div>

		<div class="test-row">
			<UiButton
				variant="primary"
				size="sm"
				:label="
					props.phase === 'recording'
						? 'Stop & Transcribe'
						: props.phase === 'transcribing'
							? 'Transcribing…'
							: 'Test Microphone'
				"
				:disabled="
					!props.speechEnabled ||
					props.phase === 'transcribing' ||
					(!props.isAndroid && props.models.length === 0)
				"
				@click="emit('toggle-test-record')"
			/>
			<span v-if="props.lastTranscript" class="transcript-preview">
				“{{ props.lastTranscript }}”
			</span>
		</div>
	</UiCard>
</template>

<style scoped>
.stt-card {
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
	min-width: 0;
}

.stt-header {
	display: flex;
	flex-wrap: wrap;
	justify-content: space-between;
	align-items: flex-start;
	gap: 0.75rem;
}

.stt-header h2 {
	margin: 0;
	font-size: 1.1rem;
}

.stt-actions {
	display: flex;
	flex-wrap: wrap;
	gap: 0.5rem;
}

.subtitle {
	margin: 0.2rem 0 0;
	font-size: 0.85rem;
}

.toggle-row {
	display: inline-flex;
	align-items: center;
	gap: 0.5rem;
	font-size: 0.9rem;
	cursor: pointer;
}

.model-row {
	display: flex;
	flex-direction: column;
	gap: 0.35rem;
}

.model-row label {
	font-size: 0.85rem;
	color: var(--text-h);
}

.model-row select {
	width: 100%;
	max-width: 360px;
	min-width: 0;
	box-sizing: border-box;
	padding: 0.45rem 0.6rem;
	border-radius: var(--radius-md);
	border: 1px solid var(--input-border);
	background: var(--input-bg);
	color: var(--text-h);
}

.test-row {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 0.75rem;
}

.transcript-preview {
	font-size: 0.9rem;
	color: var(--text-h);
	background: var(--code-bg);
	padding: 0.35rem 0.6rem;
	border-radius: var(--radius-md);
	max-width: 100%;
	overflow-wrap: anywhere;
}

.btn-primary,
.btn-secondary {
	padding: 0.45rem 0.85rem;
	border-radius: var(--radius-md);
	border: 1px solid var(--input-border);
	background: var(--input-bg);
	color: var(--text-h);
	cursor: pointer;
	font-size: 0.85rem;
}

.btn-primary {
	border-color: var(--accent-border);
}

button:disabled {
	opacity: 0.55;
	cursor: default;
}
</style>
