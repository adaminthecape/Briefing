import { join } from 'node:path';
import type { OfflineRecognizer } from 'sherpa-onnx-node';
import type { SttClient, SttModelInfo, SttTranscribeOptions } from '../../core/ports.js';
import { SPEECH_SAMPLE_RATE } from './utils/audio.js';
import { idleEngine } from './utils/idle-engine.js';

/** Returns a transcriber for the Whisper model in `modelsDir`. */
export function createTranscriber(modelsDir: string) {
	const whisperDir = join(modelsDir, 'whisper-tiny');
	// Loads the model on first use, so startup does not wait for it, and drops it when idle.
	const recognizer = idleEngine(async () => {
		const { default: sherpa } = await import('sherpa-onnx-node');
		return sherpa.OfflineRecognizer.createAsync({
			modelConfig: {
				whisper: {
					encoder: join(whisperDir, 'tiny-encoder.onnx'),
					decoder: join(whisperDir, 'tiny-decoder.onnx'),
					language: 'en',
					task: 'transcribe',
				},
				tokens: join(whisperDir, 'tiny-tokens.txt'),
				numThreads: 2,
				provider: 'cpu',
				debug: false,
			},
		});
	});

	/** Transcribes 16 kHz mono float samples. Decoding runs off the event loop. */
	return async function transcribe(samples: Float32Array): Promise<string> {
		return recognizer.use(async (rec: OfflineRecognizer) => {
			const stream = rec.createStream();
			stream.acceptWaveform({ sampleRate: SPEECH_SAMPLE_RATE, samples });
			const result = await rec.decodeAsync(stream);
			return result.text.trim();
		});
	};
}

/** Node `SttClient` adapter backed by `sherpa-onnx-node` (`whisper-tiny`). */
export function createNodeSttClient(modelsDir: string): SttClient {
	const transcribe = createTranscriber(modelsDir);
	return {
		async transcribe(samples: Float32Array, _options?: SttTranscribeOptions): Promise<string> {
			return transcribe(samples);
		},
		async listModels(): Promise<SttModelInfo[]> {
			return [{ id: 'whisper-tiny', name: 'Whisper Tiny (ONNX)' }];
		},
	};
}
