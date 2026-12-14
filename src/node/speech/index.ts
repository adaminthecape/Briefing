import { createSynthesizer, type VoicePreference } from './tts.js';
import { createTranscriber } from './stt.js';

export interface SpeechEngine {
	transcribe(samples: Float32Array): Promise<string>;
	speak(text: string): Promise<void>;
	stop(): void;
	isSpeaking(): boolean;
}

/** Speech engines that read models from `modelsDir` and voice settings from `loadVoice`. */
export function createSpeech(
	modelsDir: string,
	loadVoice: () => Promise<VoicePreference>,
): SpeechEngine {
	const synthesizer = createSynthesizer(modelsDir, loadVoice);
	return {
		transcribe: createTranscriber(modelsDir),
		speak: synthesizer.speak,
		stop: synthesizer.stop,
		isSpeaking: synthesizer.isSpeaking,
	};
}
