import { reactive } from 'vue';
import { AppVoiceSettings } from '@core/config/app-config.js';
import type { SttModelInfo } from '@core/ports.js';
import { openWhisperModelsFolder } from '@/services/platform.js';
import { getAppService } from '@/services/tauriApp.js';
import { startAudioRecording, type AudioRecording } from '@/services/audioRecorder.js';
import {
	isNativeAndroidSttAvailable,
	startNativeAndroidStt,
	type NativeSttSession,
} from '@/services/nativeStt.js';

export type SttPhase = 'idle' | 'recording' | 'transcribing';

export interface SttStateData {
	speechEnabled: boolean;
	selectedModel: string;
	models: SttModelInfo[];
	phase: SttPhase;
	loading: boolean;
	error: string | null;
	lastTranscript: string;
}

const state = reactive<SttStateData>({
	speechEnabled: true,
	selectedModel: '',
	models: [],
	phase: 'idle',
	loading: false,
	error: null,
	lastTranscript: '',
});

let activeRecording: AudioRecording | null = null;
let activeNativeStt: NativeSttSession | null = null;

function formatError(err: unknown): string {
	return err instanceof Error ? err.message : String(err);
}

export function useSttState() {
	async function loadSttSettings(): Promise<void> {
		state.loading = true;
		state.error = null;
		try {
			const service = await getAppService();
			const [config, models] = await Promise.all([
				service.getAppConfig(),
				isNativeAndroidSttAvailable() ? Promise.resolve([]) : service.listSttModels(),
			]);
			state.speechEnabled = config.speech_enabled ?? true;
			state.selectedModel = AppVoiceSettings.sttModelOf(config) ?? '';
			state.models = models;
		} catch (err) {
			state.error = formatError(err);
		} finally {
			state.loading = false;
		}
	}

	async function setSpeechEnabled(enabled: boolean): Promise<void> {
		state.error = null;
		try {
			const service = await getAppService();
			await service.updateAppConfig((cfg) => AppVoiceSettings.setSpeechEnabled(cfg, enabled));
			state.speechEnabled = enabled;
		} catch (err) {
			state.error = formatError(err);
		}
	}

	async function selectSttModel(modelId: string): Promise<void> {
		state.error = null;
		try {
			const service = await getAppService();
			await service.updateAppConfig((cfg) => AppVoiceSettings.setSttModel(cfg, modelId));
			state.selectedModel = modelId;
		} catch (err) {
			state.error = formatError(err);
		}
	}

	async function startRecording(): Promise<void> {
		if (state.phase !== 'idle') return;
		state.error = null;
		try {
			if (isNativeAndroidSttAvailable()) {
				activeNativeStt = await startNativeAndroidStt();
			} else {
				activeRecording = await startAudioRecording();
			}
			state.phase = 'recording';
		} catch (err) {
			activeRecording = null;
			activeNativeStt = null;
			state.phase = 'idle';
			state.error = formatError(err);
		}
	}

	async function stopAndTranscribe(modelOverride?: string): Promise<string | null> {
		if (state.phase !== 'recording') return null;

		if (activeNativeStt) {
			const session = activeNativeStt;
			activeNativeStt = null;
			state.phase = 'transcribing';
			state.error = null;
			try {
				const transcript = await session.stop();
				state.lastTranscript = transcript;
				return transcript;
			} catch (err) {
				state.error = formatError(err);
				return null;
			} finally {
				state.phase = 'idle';
			}
		}

		if (!activeRecording) return null;
		const recording = activeRecording;
		activeRecording = null;
		state.phase = 'transcribing';
		state.error = null;
		try {
			const samples = await recording.stop();
			const service = await getAppService();
			const transcript = await service.transcribeAudio(
				samples,
				modelOverride ? { model: modelOverride } : undefined,
			);
			state.lastTranscript = transcript;
			return transcript;
		} catch (err) {
			state.error = formatError(err);
			return null;
		} finally {
			state.phase = 'idle';
		}
	}

	function cancelRecording(): void {
		if (activeNativeStt) {
			activeNativeStt.cancel();
			activeNativeStt = null;
		}
		if (activeRecording) {
			activeRecording.cancel();
			activeRecording = null;
		}
		state.phase = 'idle';
	}

	async function openModelsFolder(): Promise<void> {
		state.error = null;
		try {
			await openWhisperModelsFolder();
		} catch (err) {
			state.error = formatError(err);
		}
	}

	return {
		state,
		loadSttSettings,
		setSpeechEnabled,
		selectSttModel,
		startRecording,
		stopAndTranscribe,
		cancelRecording,
		openModelsFolder,
	};
}
