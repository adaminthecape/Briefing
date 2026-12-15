<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import ErrorBanner from '@/components/common/ErrorBanner.vue';
import UiBadge from '@/components/ui/UiBadge.vue';
import UiBanner from '@/components/ui/UiBanner.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiHeading from '@/components/ui/UiHeading.vue';
import UiInput from '@/components/ui/UiInput.vue';
import UiPageHeader from '@/components/ui/UiPageHeader.vue';
import UiProgressBar from '@/components/ui/UiProgressBar.vue';
import UiSelect from '@/components/ui/UiSelect.vue';
import UiTextarea from '@/components/ui/UiTextarea.vue';
import {
	BROWSER_TTS_PRESETS,
	KOKORO_VOICES,
	listWebSpeechVoices,
	loadBrowserTtsModel,
	resolveTtsEngine,
	synthesizeBrowserSpeech,
	type BrowserTtsDevice,
} from '@/services/browserTts.js';
import { hasWebGpuSupport, isMobileDevice } from '@/services/platform.js';
import { isTtsSupported, speakText, stopSpeaking } from '@/services/tts.js';
import { useVoiceState } from '@/state/voiceState.js';

const { selectedVoice } = useVoiceState();

const CUSTOM_MODEL_VALUE = '__custom__';

const selectedPresetId = ref(BROWSER_TTS_PRESETS[0].id);
const customModelId = ref('');
const device = ref<BrowserTtsDevice>(!isMobileDevice() && hasWebGpuSupport() ? 'webgpu' : 'wasm');
const kokoroVoice = ref(
	KOKORO_VOICES.some((v) => v.id === selectedVoice.value)
		? selectedVoice.value
		: KOKORO_VOICES[0].id,
);
const kokoroSpeed = ref('1');
const text = ref(BROWSER_TTS_PRESETS[0].sampleText);

const loadingModel = ref(false);
const synthesizing = ref(false);
const loadProgress = ref<number | null>(null);
const loadFileLabel = ref('');
const loadedModelKey = ref<string | null>(null);
const lastLoadMs = ref<number | null>(null);
const lastSynthesisMs = ref<number | null>(null);
const lastDurationSec = ref<number | null>(null);
const lastSampleRate = ref<number | null>(null);
const audioUrl = ref<string | null>(null);
const error = ref<string | null>(null);

const webSpeechAvailable = isTtsSupported();
const webVoices = ref<SpeechSynthesisVoice[]>([]);
const selectedWebVoiceUri = ref('');
const webRate = ref('1');
const webSpeaking = ref(false);

const activeModelId = computed(() =>
	selectedPresetId.value === CUSTOM_MODEL_VALUE
		? customModelId.value.trim()
		: selectedPresetId.value,
);

const isCurrentModelLoaded = computed(
	() => loadedModelKey.value === `${activeModelId.value}:${device.value}`,
);

const selectedPreset = computed(() =>
	BROWSER_TTS_PRESETS.find((preset) => preset.id === selectedPresetId.value),
);

const activeEngine = computed(() =>
	resolveTtsEngine(activeModelId.value, selectedPreset.value?.engine),
);

const isKokoroSelected = computed(() => activeEngine.value === 'kokoro');

watch(selectedPresetId, (nextId) => {
	const preset = BROWSER_TTS_PRESETS.find((item) => item.id === nextId);
	if (preset) {
		text.value = preset.sampleText;
	}
});

function refreshWebVoices(): void {
	webVoices.value = listWebSpeechVoices();
	if (!selectedWebVoiceUri.value && webVoices.value.length > 0) {
		selectedWebVoiceUri.value = webVoices.value[0].voiceURI;
	}
}

function revokeAudioUrl(): void {
	if (audioUrl.value) {
		URL.revokeObjectURL(audioUrl.value);
		audioUrl.value = null;
	}
}

async function handleLoadModel(): Promise<void> {
	error.value = null;
	loadingModel.value = true;
	loadProgress.value = null;
	loadFileLabel.value = 'Initializing...';
	try {
		const res = await loadBrowserTtsModel(
			activeModelId.value,
			device.value,
			(info) => {
				if (typeof info.progress === 'number') {
					loadProgress.value = Math.round(info.progress);
				}
				loadFileLabel.value = info.file ? `${info.status}: ${info.file}` : info.status;
			},
			activeEngine.value,
		);
		loadedModelKey.value = `${activeModelId.value}:${device.value}`;
		lastLoadMs.value = res.loadMs;
		loadFileLabel.value = 'Model ready';
	} catch (err) {
		error.value = err instanceof Error ? err.message : String(err);
	} finally {
		loadingModel.value = false;
	}
}

async function handleGenerateAndPlay(): Promise<void> {
	error.value = null;
	synthesizing.value = true;
	loadProgress.value = null;
	try {
		const speedNum = Number(kokoroSpeed.value);
		const result = await synthesizeBrowserSpeech(
			activeModelId.value,
			device.value,
			text.value,
			(info) => {
				if (typeof info.progress === 'number') {
					loadProgress.value = Math.round(info.progress);
				}
				loadFileLabel.value = info.file ? `${info.status}: ${info.file}` : info.status;
			},
			{
				engine: activeEngine.value,
				voice: kokoroVoice.value,
				speed: Number.isFinite(speedNum) ? speedNum : 1,
			},
		);
		loadedModelKey.value = `${activeModelId.value}:${device.value}`;
		revokeAudioUrl();
		audioUrl.value = result.audioUrl;
		lastSynthesisMs.value = result.synthesisMs;
		lastDurationSec.value = result.durationSeconds;
		lastSampleRate.value = result.samplingRate;
		loadFileLabel.value = 'Model ready';
	} catch (err) {
		error.value = err instanceof Error ? err.message : String(err);
	} finally {
		synthesizing.value = false;
	}
}

async function handleSpeakWebSpeech(): Promise<void> {
	if (!webSpeechAvailable || !text.value.trim()) {
		return;
	}
	error.value = null;
	const rateNum = Number(webRate.value);
	const chosen = webVoices.value.find((v) => v.voiceURI === selectedWebVoiceUri.value);
	if (chosen && typeof window !== 'undefined' && 'speechSynthesis' in window) {
		stopSpeaking();
		const utterance = new SpeechSynthesisUtterance(text.value.trim());
		utterance.voice = chosen;
		utterance.rate = Number.isFinite(rateNum) ? Math.min(2, Math.max(0.5, rateNum)) : 1;
		utterance.onstart = () => {
			webSpeaking.value = true;
		};
		utterance.onend = () => {
			webSpeaking.value = false;
		};
		utterance.onerror = () => {
			webSpeaking.value = false;
		};
		window.speechSynthesis.speak(utterance);
		return;
	}
	await speakText(text.value, {
		rate: Number.isFinite(rateNum) ? rateNum : 1,
		onStart: () => {
			webSpeaking.value = true;
		},
		onEnd: () => {
			webSpeaking.value = false;
		},
	});
}

function handleStopWebSpeech(): void {
	stopSpeaking();
	webSpeaking.value = false;
}

onMounted(() => {
	refreshWebVoices();
	if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
		window.speechSynthesis.addEventListener('voiceschanged', refreshWebVoices);
	}
});

onBeforeUnmount(() => {
	revokeAudioUrl();
	handleStopWebSpeech();
	if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
		window.speechSynthesis.removeEventListener('voiceschanged', refreshWebVoices);
	}
});
</script>

<template>
	<main class="voice-test-view">
		<UiPageHeader
			icon="volume-high"
			title="Voice Model Test"
			badge="Browser Sandbox"
		/>

		<ErrorBanner :message="error" />

		<UiBanner
			variant="info"
			icon="volume-high"
			title="In-Browser Neural TTS"
			message="Test Hugging Face ONNX text-to-speech models directly in your browser (cached after first download) and compare against built-in Web Speech voices."
		/>

		<UiCard padding="md" class="voice-card">
			<div class="card-header">
				<UiHeading
					:level="2"
					:subtitle="
						isKokoroSelected
							? 'Runs locally via kokoro-js (fp32 on WebGPU, q8 on WASM)'
							: 'Runs locally via @huggingface/transformers (ONNX)'
					"
				>
					Neural Browser Voice Model
				</UiHeading>
				<UiBadge :variant="isCurrentModelLoaded ? 'accent' : 'default'">
					{{ isCurrentModelLoaded ? 'Loaded' : 'Not loaded' }}
				</UiBadge>
			</div>

			<div class="controls-grid">
				<UiSelect
					id="voice-model-preset"
					v-model="selectedPresetId"
					label="Model Preset"
					:disabled="loadingModel || synthesizing"
				>
					<option
						v-for="preset in BROWSER_TTS_PRESETS"
						:key="preset.id"
						:value="preset.id"
					>
						{{ preset.label }} ({{ preset.language }}, {{ preset.sizeLabel }})
					</option>
					<option :value="CUSTOM_MODEL_VALUE">Custom Hugging Face ONNX model...</option>
				</UiSelect>

				<UiSelect
					id="voice-model-device"
					v-model="device"
					label="Execution Device"
					:disabled="loadingModel || synthesizing"
				>
					<option value="webgpu" :disabled="!hasWebGpuSupport()">
						WebGPU {{ hasWebGpuSupport() ? '(GPU)' : '(Unavailable)' }}
					</option>
					<option value="wasm">WASM (CPU)</option>
				</UiSelect>
			</div>

			<div v-if="isKokoroSelected" class="controls-grid">
				<UiSelect
					id="kokoro-voice-select"
					v-model="kokoroVoice"
					label="Kokoro Voice"
					:disabled="loadingModel || synthesizing"
				>
					<option
						v-for="voice in KOKORO_VOICES"
						:key="voice.id"
						:value="voice.id"
					>
						{{ voice.label }}
					</option>
				</UiSelect>

				<UiSelect
					id="kokoro-speed-select"
					v-model="kokoroSpeed"
					label="Speed"
					:disabled="loadingModel || synthesizing"
				>
					<option value="0.8">0.8x (Slow)</option>
					<option value="0.9">0.9x</option>
					<option value="1">1.0x (Normal)</option>
					<option value="1.15">1.15x</option>
					<option value="1.3">1.3x</option>
				</UiSelect>
			</div>

			<UiInput
				v-if="selectedPresetId === CUSTOM_MODEL_VALUE"
				id="voice-custom-model"
				v-model="customModelId"
				label="Custom Hugging Face Model ID"
				placeholder="e.g. Xenova/mms-tts-ita"
				:disabled="loadingModel || synthesizing"
			/>

			<p v-else-if="selectedPreset" class="preset-hint">
				Model ID: <code>{{ selectedPreset.id }}</code>
			</p>

			<UiTextarea
				id="voice-sample-text"
				v-model="text"
				label="Text to Speak"
				:rows="3"
				:disabled="synthesizing"
			/>

			<UiProgressBar
				v-if="loadingModel || (synthesizing && !isCurrentModelLoaded)"
				:value="loadProgress"
				:label="loadFileLabel || 'Downloading model...'"
			/>

			<div class="action-row">
				<UiButton
					variant="secondary"
					size="sm"
					icon="reset"
					:loading="loadingModel"
					:disabled="synthesizing || !activeModelId"
					@click="handleLoadModel"
				>
					{{ isCurrentModelLoaded ? 'Reload Model' : 'Preload Model' }}
				</UiButton>

				<UiButton
					variant="primary"
					size="sm"
					icon="play"
					:loading="synthesizing"
					:disabled="loadingModel || !activeModelId || !text.trim()"
					@click="handleGenerateAndPlay"
				>
					Generate &amp; Play
				</UiButton>
			</div>

			<div v-if="audioUrl" class="audio-output">
				<audio :src="audioUrl" controls autoplay class="audio-player" />
				<div class="metrics-row">
					<span v-if="lastSynthesisMs !== null">
						Synthesized in <strong>{{ lastSynthesisMs }} ms</strong>
					</span>
					<span v-if="lastDurationSec !== null">
						Duration: <strong>{{ lastDurationSec.toFixed(2) }}s</strong>
					</span>
					<span v-if="lastSampleRate !== null">
						Sample rate: <strong>{{ lastSampleRate }} Hz</strong>
					</span>
					<span v-if="lastLoadMs !== null && lastLoadMs > 0">
						Load time: <strong>{{ (lastLoadMs / 1000).toFixed(1) }}s</strong>
					</span>
				</div>
			</div>
		</UiCard>

		<UiCard padding="md" class="voice-card">
			<UiHeading
				:level="2"
				subtitle="Built-in OS/browser speechSynthesis voices for quick quality comparison"
			>
				Web Speech API (Baseline)
			</UiHeading>

			<p v-if="!webSpeechAvailable" class="muted-note">
				Web Speech synthesis is not supported in this browser/WebView.
			</p>

			<template v-else>
				<div class="controls-grid">
					<UiSelect
						id="web-speech-voice"
						v-model="selectedWebVoiceUri"
						label="System Voice"
						:disabled="webVoices.length === 0"
					>
						<option v-if="webVoices.length === 0" value="">No system voices found</option>
						<option
							v-for="voice in webVoices"
							:key="voice.voiceURI"
							:value="voice.voiceURI"
						>
							{{ voice.name }} ({{ voice.lang }})
						</option>
					</UiSelect>

					<UiSelect id="web-speech-rate" v-model="webRate" label="Speed">
						<option value="0.8">0.8x (Slow)</option>
						<option value="0.9">0.9x</option>
						<option value="1">1.0x (Normal)</option>
						<option value="1.15">1.15x</option>
						<option value="1.3">1.3x</option>
					</UiSelect>
				</div>

				<div class="action-row">
					<UiButton
						variant="secondary"
						size="sm"
						icon="volume-high"
						:disabled="!text.trim()"
						@click="handleSpeakWebSpeech"
					>
						Speak (Web Speech)
					</UiButton>
					<UiButton
						v-if="webSpeaking"
						variant="ghost"
						size="sm"
						icon="stop"
						@click="handleStopWebSpeech"
					>
						Stop
					</UiButton>
				</div>
			</template>
		</UiCard>
	</main>
</template>

<style scoped>
.voice-test-view {
	max-width: 960px;
	width: 100%;
	margin: 0 auto;
	padding: 0 var(--space-lg) var(--space-xl);
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
	box-sizing: border-box;
	text-align: left;
}

.voice-card {
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
}

.card-header {
	display: flex;
	align-items: flex-start;
	justify-content: space-between;
	gap: var(--space-sm);
	flex-wrap: wrap;
}

.controls-grid {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
	gap: var(--space-md);
}

.preset-hint,
.muted-note {
	margin: 0;
	font-size: 0.85rem;
	color: var(--text);
}

.action-row {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: var(--space-sm);
}

.audio-output {
	display: flex;
	flex-direction: column;
	gap: var(--space-sm);
	padding-top: var(--space-sm);
	border-top: 1px solid var(--border);
}

.audio-player {
	width: 100%;
}

.metrics-row {
	display: flex;
	flex-wrap: wrap;
	gap: var(--space-md);
	font-size: 0.82rem;
	color: var(--text);
}

.metrics-row strong {
	color: var(--text-h);
}
</style>
