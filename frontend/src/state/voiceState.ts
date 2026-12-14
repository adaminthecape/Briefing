import { computed, readonly, ref } from 'vue';
import { AppVoiceSettings } from '../../../src/core/config/app-config.js';
import { isVoiceName } from '../../../src/core/speech/voices.js';
import { getAppService } from '../services/tauriApp.js';
import { KOKORO_VOICES } from '../services/browserTts.js';
import { isTtsSupported as isWebSpeechSupported } from '../services/tts.js';

export const VOICE_STORAGE_KEY = 'briefing_tts_voice';
export const WEBSPEECH_VOICE_ID = 'webspeech';

export interface VoicePickerOption {
	id: string;
	label: string;
	group: 'Kokoro Neural' | 'Browser';
}

function isKokoroSupported(): boolean {
	return typeof Worker !== 'undefined' && typeof Audio !== 'undefined';
}

function isValidVoiceId(voiceId: string): boolean {
	return voiceId === WEBSPEECH_VOICE_ID || KOKORO_VOICES.some((v) => v.id === voiceId);
}

function getDefaultVoiceId(): string {
	return isKokoroSupported() ? KOKORO_VOICES[0].id : WEBSPEECH_VOICE_ID;
}

function readStoredVoice(): string {
	if (typeof localStorage === 'undefined') {
		return getDefaultVoiceId();
	}
	const saved = localStorage.getItem(VOICE_STORAGE_KEY);
	if (saved && isValidVoiceId(saved)) {
		return saved;
	}
	return getDefaultVoiceId();
}

const selectedVoice = ref<string>(readStoredVoice());
let configInitPromise: Promise<void> | null = null;

const voiceOptions = computed<readonly VoicePickerOption[]>(() => {
	const options: VoicePickerOption[] = KOKORO_VOICES.map((voice) => ({
		id: voice.id,
		label: voice.label,
		group: 'Kokoro Neural',
	}));
	if (isWebSpeechSupported()) {
		options.push({
			id: WEBSPEECH_VOICE_ID,
			label: 'Browser Web Speech (Fallback)',
			group: 'Browser',
		});
	}
	return options;
});

const selectedVoiceLabel = computed(() => {
	const match = voiceOptions.value.find((opt) => opt.id === selectedVoice.value);
	return match?.label ?? selectedVoice.value;
});

/**
 * Loads the persisted speaker from core AppConfig if no localStorage override exists yet.
 */
export async function initVoiceFromConfig(): Promise<void> {
	if (typeof localStorage !== 'undefined' && localStorage.getItem(VOICE_STORAGE_KEY)) {
		return;
	}
	if (!configInitPromise) {
		configInitPromise = (async () => {
			try {
				const service = await getAppService();
				const voiceSettings = AppVoiceSettings.voiceSettingsOf(await service.getAppConfig());
				if (KOKORO_VOICES.some((v) => v.id === voiceSettings.speaker)) {
					selectedVoice.value = voiceSettings.speaker;
				}
			} catch {
				// Ignore config read errors on startup
			}
		})();
	}
	return configInitPromise;
}

/**
 * Sets the global default voice model for all frontend voice interactions.
 */
export function setSelectedVoice(voiceId: string): void {
	if (!isValidVoiceId(voiceId)) {
		return;
	}
	selectedVoice.value = voiceId;
	if (typeof localStorage !== 'undefined') {
		localStorage.setItem(VOICE_STORAGE_KEY, voiceId);
	}
	if (isVoiceName(voiceId)) {
		void getAppService()
			.then((service) =>
				service.updateAppConfig((cfg) => AppVoiceSettings.setVoiceSpeaker(cfg, voiceId)),
			)
			.catch(() => {
				// Best-effort persistence to core config
			});
	}
}

export function useVoiceState() {
	return {
		selectedVoice: readonly(selectedVoice),
		selectedVoiceLabel,
		voiceOptions,
		setSelectedVoice,
		initVoiceFromConfig,
	};
}
