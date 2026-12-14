import type {
	AutomaticSpeechRecognitionPipeline,
	ProgressInfo,
} from '@huggingface/transformers';
import type { ModelLoadTracker } from '../../core/llm/local/model-load.js';
import type { SttClient, SttModelInfo, SttTranscribeOptions } from '../../core/ports.js';
import { PipelineError } from '../../core/utils/errors.js';

type TransformersModule = typeof import('@huggingface/transformers');

export interface BrowserSttModelPreset {
	id: string;
	name: string;
	sizeBytes: number;
}

export const BROWSER_STT_MODEL_PRESETS: readonly BrowserSttModelPreset[] = [
	{
		id: 'onnx-community/whisper-tiny.en',
		name: 'Whisper Tiny (English, ~75 MB)',
		sizeBytes: 75_000_000,
	},
	{
		id: 'onnx-community/whisper-base.en',
		name: 'Whisper Base (English, ~145 MB)',
		sizeBytes: 145_000_000,
	},
	{
		id: 'onnx-community/whisper-tiny',
		name: 'Whisper Tiny (Multilingual, ~75 MB)',
		sizeBytes: 75_000_000,
	},
];

const DEFAULT_BROWSER_STT_MODEL = BROWSER_STT_MODEL_PRESETS[0]!.id;

function resolveModelId(requested?: string): string {
	const trimmed = requested?.trim();
	if (trimmed && trimmed.includes('/')) {
		return trimmed;
	}
	return DEFAULT_BROWSER_STT_MODEL;
}

function hasWebGpu(): boolean {
	return typeof navigator !== 'undefined' && 'gpu' in navigator && Boolean(navigator.gpu);
}

interface LoadedSttModel {
	modelId: string;
	transcriber: AutomaticSpeechRecognitionPipeline;
}

/**
 * In-browser `SttClient` backed by `@huggingface/transformers` Whisper (WebGPU or WASM).
 */
export class BrowserSttClient implements SttClient {
	private current: { modelId: string; ready: Promise<LoadedSttModel> } | null = null;
	private queue: Promise<unknown> = Promise.resolve();

	constructor(private readonly loadTracker?: ModelLoadTracker) {}

	transcribe(samples: Float32Array, options?: SttTranscribeOptions): Promise<string> {
		if (samples.length === 0) {
			return Promise.resolve('');
		}
		const modelId = resolveModelId(options?.model);
		const result = this.queue.then(() =>
			this.modelFor(modelId).then((loaded) => this.run(loaded, samples, options)),
		);
		this.queue = result.catch(() => undefined);
		return result;
	}

	async listModels(): Promise<SttModelInfo[]> {
		return BROWSER_STT_MODEL_PRESETS.map((preset) => ({
			id: preset.id,
			name: preset.name,
			sizeBytes: preset.sizeBytes,
		}));
	}

	private modelFor(modelId: string): Promise<LoadedSttModel> {
		if (this.current?.modelId === modelId) return this.current.ready;
		const previous = this.current;
		const ready = (async () => {
			if (previous) {
				try {
					const loaded = await previous.ready;
					await loaded.transcriber.dispose();
				} catch {
					// Ignore disposal errors from a failed or already-disposed model.
				}
			}
			return this.load(modelId);
		})();
		this.current = { modelId, ready };
		ready.catch(() => {
			if (this.current?.ready === ready) this.current = null;
		});
		return ready;
	}

	private async load(modelId: string): Promise<LoadedSttModel> {
		const tracker = this.loadTracker;
		tracker?.update({ state: 'loading', modelId, file: null, progress: null });
		try {
			const lib: TransformersModule = await import('@huggingface/transformers');
			const transcriber = await lib.pipeline('automatic-speech-recognition', modelId, {
				device: hasWebGpu() ? 'webgpu' : 'wasm',
				dtype: 'q8',
				progress_callback: (info: ProgressInfo) => {
					if (!tracker) return;
					if (info.status === 'initiate' || info.status === 'download') {
						tracker.update({ state: 'loading', modelId, file: info.file, progress: 0 });
					} else if (info.status === 'progress') {
						tracker.update({
							state: 'loading',
							modelId,
							file: info.file,
							progress: Math.round(info.progress),
						});
					} else if (info.status === 'done') {
						tracker.update({ state: 'loading', modelId, file: info.file, progress: null });
					}
				},
			});
			tracker?.update({ state: 'ready', modelId });
			return { modelId, transcriber };
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			tracker?.update({ state: 'error', modelId, message });
			throw new PipelineError(`Failed to load in-browser Whisper model "${modelId}": ${message}`);
		}
	}

	private async run(
		loaded: LoadedSttModel,
		samples: Float32Array,
		options?: SttTranscribeOptions,
	): Promise<string> {
		const isEnglishOnly = loaded.modelId.endsWith('.en');
		const lang = options?.language?.trim();
		const callOptions =
			!isEnglishOnly && lang && lang !== 'auto' ? { language: lang } : undefined;
		try {
			const output = await loaded.transcriber(samples, callOptions);
			const first = Array.isArray(output) ? output[0] : output;
			return (first?.text ?? '').trim();
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			throw new PipelineError(`In-browser speech-to-text failed: ${message}`);
		}
	}
}
