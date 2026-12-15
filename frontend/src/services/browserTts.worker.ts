import type {
	BrowserTtsDevice,
	BrowserTtsEngine,
	BrowserTtsSynthesisOptions,
	TtsLoadProgress,
} from '@/services/browserTts.js';

type WorkerRequest =
	| {
			id: number;
			type: 'load';
			modelId: string;
			device: BrowserTtsDevice;
			engine: BrowserTtsEngine;
	  }
	| {
			id: number;
			type: 'synthesize';
			modelId: string;
			device: BrowserTtsDevice;
			engine: BrowserTtsEngine;
			text: string;
			options?: BrowserTtsSynthesisOptions;
	  };

type WorkerResponse =
	| { id: number; type: 'progress'; progress: TtsLoadProgress }
	| { id: number; type: 'loaded'; loadMs: number }
	| {
			id: number;
			type: 'synthesized';
			audioBuffer: ArrayBuffer;
			samplingRate: number;
			synthesisMs: number;
	  }
	| { id: number; type: 'error'; message: string };

type TransformersModule = typeof import('@huggingface/transformers');
type KokoroModule = typeof import('kokoro-js');
type TextToAudioRunner = (
	text: string,
	options?: BrowserTtsSynthesisOptions,
) => Promise<{
	audio: Float32Array;
	sampling_rate: number;
}>;

let cachedCacheKey: string | null = null;
let cachedRunner: TextToAudioRunner | null = null;
let cachedLoadPromise: Promise<TextToAudioRunner> | null = null;

async function ensureModelLoaded(
	requestId: number,
	modelId: string,
	device: BrowserTtsDevice,
	engine: BrowserTtsEngine,
): Promise<{ runner: TextToAudioRunner; loadMs: number }> {
	const cacheKey = `${engine}:${modelId}:${device}`;
	if (cachedRunner && cachedCacheKey === cacheKey) {
		return { runner: cachedRunner, loadMs: 0 };
	}

	const start = performance.now();
	if (!cachedLoadPromise || cachedCacheKey !== cacheKey) {
		cachedRunner = null;
		cachedCacheKey = cacheKey;
		cachedLoadPromise = (async (): Promise<TextToAudioRunner> => {
			const onProg = (info: { status?: string; file?: string; progress?: number }) => {
				const msg: WorkerResponse = {
					id: requestId,
					type: 'progress',
					progress: {
						status: info.status ?? 'loading',
						file: info.file,
						progress: typeof info.progress === 'number' ? info.progress : undefined,
					},
				};
				self.postMessage(msg);
			};

			if (engine === 'kokoro') {
				const { KokoroTTS }: KokoroModule = await import('kokoro-js');
				let tts: Awaited<ReturnType<typeof KokoroTTS.from_pretrained>>;
				if (device === 'webgpu') {
					try {
						tts = await KokoroTTS.from_pretrained(modelId, {
							dtype: 'fp32',
							device: 'webgpu',
							progress_callback: onProg,
						});
					} catch {
						// Fall back to quantized WASM if WebGPU initialization fails
						onProg({ status: 'fallback', file: 'Switching to WASM (q8)…' });
						tts = await KokoroTTS.from_pretrained(modelId, {
							dtype: 'q8',
							device: 'wasm',
							progress_callback: onProg,
						});
					}
				} else {
					tts = await KokoroTTS.from_pretrained(modelId, {
						dtype: 'q8',
						device: 'wasm',
						progress_callback: onProg,
					});
				}
				const runner: TextToAudioRunner = async (text, options) => {
					const voice = (options?.voice || 'af_heart') as keyof typeof tts.voices;
					const speed = options?.speed ?? 1;
					const raw = await tts.generate(text, { voice, speed });
					return {
						audio: raw.audio,
						sampling_rate: raw.sampling_rate,
					};
				};
				cachedRunner = runner;
				return runner;
			}

			const lib: TransformersModule = await import('@huggingface/transformers');
			const pipe = await lib.pipeline('text-to-speech', modelId, {
				device,
				progress_callback: onProg,
			});
			const runner: TextToAudioRunner = async (text) => {
				const out = await (pipe as unknown as (input: string) => Promise<{
					audio: Float32Array;
					sampling_rate: number;
				}>)(text);
				return out;
			};
			cachedRunner = runner;
			return runner;
		})().catch((err) => {
			cachedRunner = null;
			cachedCacheKey = null;
			cachedLoadPromise = null;
			throw err;
		});
	}

	const runner = await cachedLoadPromise;
	return { runner, loadMs: Math.round(performance.now() - start) };
}

self.addEventListener('message', async (event: MessageEvent<WorkerRequest>) => {
	const req = event.data;
	try {
		const { runner, loadMs } = await ensureModelLoaded(
			req.id,
			req.modelId,
			req.device,
			req.engine,
		);
		if (req.type === 'load') {
			const res: WorkerResponse = { id: req.id, type: 'loaded', loadMs };
			self.postMessage(res);
			return;
		}

		const synthProgress: WorkerResponse = {
			id: req.id,
			type: 'progress',
			progress: { status: 'synthesizing' },
		};
		self.postMessage(synthProgress);

		const start = performance.now();
		const result = await runner(req.text, req.options);
		const synthesisMs = Math.round(performance.now() - start);
		const copy = new Float32Array(result.audio);
		const res: WorkerResponse = {
			id: req.id,
			type: 'synthesized',
			audioBuffer: copy.buffer,
			samplingRate: result.sampling_rate,
			synthesisMs,
		};
		self.postMessage(res, { transfer: [copy.buffer] });
	} catch (err) {
		const res: WorkerResponse = {
			id: req.id,
			type: 'error',
			message: err instanceof Error ? err.message : String(err),
		};
		self.postMessage(res);
	}
});
