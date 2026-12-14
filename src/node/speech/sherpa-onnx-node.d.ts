// sherpa-onnx-node ships without type declarations. This covers only the API the speech modules use.
declare module 'sherpa-onnx-node' {
	export interface SpeechWaveform {
		sampleRate: number;
		samples: Float32Array;
	}

	export interface OfflineStream {
		acceptWaveform(waveform: SpeechWaveform): void;
	}

	export interface OfflineRecognizerConfig {
		modelConfig: {
			whisper: {
				encoder: string;
				decoder: string;
				language: string;
				task: 'transcribe' | 'translate';
			};
			tokens: string;
			numThreads: number;
			provider: string;
			debug: boolean;
		};
	}

	export class OfflineRecognizer {
		static createAsync(config: OfflineRecognizerConfig): Promise<OfflineRecognizer>;
		createStream(): OfflineStream;
		decodeAsync(stream: OfflineStream): Promise<{ text: string }>;
	}

	export interface OfflineTtsConfig {
		model: {
			kokoro: {
				model: string;
				voices: string;
				tokens: string;
				dataDir: string;
				lang: string;
			};
			numThreads: number;
			provider: string;
			debug: boolean;
		};
	}

	export interface GeneratedAudio {
		samples: Float32Array;
		sampleRate: number;
	}

	export class OfflineTts {
		static createAsync(config: OfflineTtsConfig): Promise<OfflineTts>;
		generateAsync(request: { text: string; sid: number; speed: number }): Promise<GeneratedAudio>;
	}

	// sherpa-onnx-node is CommonJS with an object-literal export, so Node's ESM loader
	// cannot detect the named exports. Consumers must use the default import.
	const sherpaOnnx: {
		OfflineRecognizer: typeof OfflineRecognizer;
		OfflineTts: typeof OfflineTts;
	};
	export default sherpaOnnx;
}
