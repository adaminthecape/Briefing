import { hasWebGpuSupport } from '@/services/platform.js';

export type BrowserTtsDevice = 'wasm' | 'webgpu';
export type BrowserTtsEngine = 'kokoro' | 'transformers';

export interface BrowserTtsModelPreset {
	id: string;
	engine: BrowserTtsEngine;
	label: string;
	language: string;
	sizeLabel: string;
	sampleText: string;
}

export interface KokoroVoiceOption {
	id: string;
	label: string;
	language: string;
	gender: string;
}

export const KOKORO_MODEL_ID = 'onnx-community/Kokoro-82M-v1.0-ONNX';

export const KOKORO_VOICES: readonly KokoroVoiceOption[] = [
	{ id: 'af_heart', label: 'Heart (US Female, Grade A)', language: 'en-US', gender: 'Female' },
	{ id: 'af_bella', label: 'Bella (US Female, Grade A-)', language: 'en-US', gender: 'Female' },
	{ id: 'af_nicole', label: 'Nicole (US Female)', language: 'en-US', gender: 'Female' },
	{ id: 'af_sarah', label: 'Sarah (US Female)', language: 'en-US', gender: 'Female' },
	{ id: 'af_sky', label: 'Sky (US Female)', language: 'en-US', gender: 'Female' },
	{ id: 'am_adam', label: 'Adam (US Male)', language: 'en-US', gender: 'Male' },
	{ id: 'am_michael', label: 'Michael (US Male)', language: 'en-US', gender: 'Male' },
	{ id: 'bf_emma', label: 'Emma (UK Female)', language: 'en-GB', gender: 'Female' },
	{ id: 'bf_isabella', label: 'Isabella (UK Female)', language: 'en-GB', gender: 'Female' },
	{ id: 'bm_george', label: 'George (UK Male)', language: 'en-GB', gender: 'Male' },
	{ id: 'bm_lewis', label: 'Lewis (UK Male)', language: 'en-GB', gender: 'Male' },
];

export const BROWSER_TTS_PRESETS: readonly BrowserTtsModelPreset[] = [
	{
		id: KOKORO_MODEL_ID,
		engine: 'kokoro',
		label: 'Kokoro-82M v1.0',
		language: 'English US/UK',
		sizeLabel: '~86 MB (q8) / fp32',
		sampleText:
			'Hello! Welcome to your voice language coaching session. How is your day going so far?',
	},
	{
		id: 'Xenova/mms-tts-eng',
		engine: 'transformers',
		label: 'MMS-TTS English',
		language: 'English',
		sizeLabel: '~145 MB',
		sampleText: 'Hello! Welcome to your voice language coaching session. How was your day?',
	},
	{
		id: 'Xenova/mms-tts-fra',
		engine: 'transformers',
		label: 'MMS-TTS French',
		language: 'French',
		sizeLabel: '~145 MB',
		sampleText: 'Bonjour ! Je voudrais un café et un croissant, s’il vous plaît.',
	},
	{
		id: 'Xenova/mms-tts-spa',
		engine: 'transformers',
		label: 'MMS-TTS Spanish',
		language: 'Spanish',
		sizeLabel: '~145 MB',
		sampleText: '¡Hola! ¿Cómo estás hoy? Me gustaría practicar español contigo.',
	},
	{
		id: 'Xenova/mms-tts-deu',
		engine: 'transformers',
		label: 'MMS-TTS German',
		language: 'German',
		sizeLabel: '~145 MB',
		sampleText: 'Guten Tag! Wie geht es Ihnen? Ich möchte heute Deutsch üben.',
	},
	{
		id: 'Xenova/mms-tts-por',
		engine: 'transformers',
		label: 'MMS-TTS Portuguese',
		language: 'Portuguese',
		sizeLabel: '~145 MB',
		sampleText: 'Olá! Tudo bem? Gostaria de praticar português com você hoje.',
	},
];

export interface TtsLoadProgress {
	status: string;
	file?: string;
	progress?: number;
}

export interface BrowserTtsSynthesisOptions {
	voice?: string;
	speed?: number;
	engine?: BrowserTtsEngine;
}

export interface BrowserTtsSynthesisResult {
	audioBlob: Blob;
	audioUrl: string;
	samplingRate: number;
	durationSeconds: number;
	synthesisMs: number;
}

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

interface PendingRequest {
	resolve: (value: WorkerResponse) => void;
	reject: (err: Error) => void;
	onProgress?: (progress: TtsLoadProgress) => void;
}

let workerInstance: Worker | null = null;
let nextRequestId = 1;
const pendingRequests = new Map<number, PendingRequest>();

function getTtsWorker(): Worker {
	if (typeof Worker === 'undefined') {
		throw new Error('Web Workers are not supported in this environment.');
	}
	if (!workerInstance) {
		workerInstance = new Worker(new URL('./browserTts.worker.ts', import.meta.url), {
			type: 'module',
		});
		workerInstance.addEventListener('message', (event: MessageEvent<WorkerResponse>) => {
			const msg = event.data;
			const pending = pendingRequests.get(msg.id);
			if (!pending) {
				return;
			}
			if (msg.type === 'progress') {
				pending.onProgress?.(msg.progress);
				return;
			}
			pendingRequests.delete(msg.id);
			if (msg.type === 'error') {
				pending.reject(new Error(msg.message));
				return;
			}
			pending.resolve(msg);
		});
		workerInstance.addEventListener('error', (event) => {
			const err = new Error(event.message || 'TTS worker crashed.');
			for (const pending of pendingRequests.values()) {
				pending.reject(err);
			}
			pendingRequests.clear();
			workerInstance?.terminate();
			workerInstance = null;
		});
	}
	return workerInstance;
}

function sendWorkerRequest(
	payload: Record<string, unknown>,
	onProgress?: (progress: TtsLoadProgress) => void,
): Promise<WorkerResponse> {
	const worker = getTtsWorker();
	const id = nextRequestId++;
	return new Promise<WorkerResponse>((resolve, reject) => {
		pendingRequests.set(id, { resolve, reject, onProgress });
		worker.postMessage({ id, ...payload });
	});
}

export function resolveTtsEngine(modelId: string, explicit?: BrowserTtsEngine): BrowserTtsEngine {
	if (explicit) {
		return explicit;
	}
	return modelId.toLowerCase().includes('kokoro') ? 'kokoro' : 'transformers';
}

/** Encodes mono `Float32Array` PCM samples (-1..1) into a 16-bit WAV `Blob`. */
export function encodePcmToWavBlob(samples: Float32Array, sampleRate: number): Blob {
	const numSamples = samples.length;
	const dataByteLength = numSamples * 2;
	const buffer = new ArrayBuffer(44 + dataByteLength);
	const view = new DataView(buffer);

	const writeString = (offset: number, value: string) => {
		for (let i = 0; i < value.length; i += 1) {
			view.setUint8(offset + i, value.charCodeAt(i));
		}
	};

	writeString(0, 'RIFF');
	view.setUint32(4, 36 + dataByteLength, true);
	writeString(8, 'WAVE');
	writeString(12, 'fmt ');
	view.setUint32(16, 16, true);
	view.setUint16(20, 1, true);
	view.setUint16(22, 1, true);
	view.setUint32(24, sampleRate, true);
	view.setUint32(28, sampleRate * 2, true);
	view.setUint16(32, 2, true);
	view.setUint16(34, 16, true);
	writeString(36, 'data');
	view.setUint32(40, dataByteLength, true);

	let offset = 44;
	for (let i = 0; i < numSamples; i += 1) {
		const clamped = Math.max(-1, Math.min(1, samples[i] ?? 0));
		view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
		offset += 2;
	}

	return new Blob([buffer], { type: 'audio/wav' });
}

/** Loads (and caches) a browser neural TTS pipeline in a background Web Worker. */
export async function loadBrowserTtsModel(
	modelId: string,
	device: BrowserTtsDevice,
	onProgress?: (progress: TtsLoadProgress) => void,
	explicitEngine?: BrowserTtsEngine,
): Promise<{ loadMs: number }> {
	const trimmedId = modelId.trim();
	if (!trimmedId) {
		throw new Error('Please provide a Hugging Face ONNX TTS model ID.');
	}
	if (device === 'webgpu' && !hasWebGpuSupport()) {
		throw new Error('WebGPU is not available in this browser; switch device to WASM.');
	}

	const engine = resolveTtsEngine(trimmedId, explicitEngine);
	const res = await sendWorkerRequest(
		{
			type: 'load',
			modelId: trimmedId,
			device,
			engine,
		},
		onProgress,
	);
	if (res.type !== 'loaded') {
		throw new Error('Unexpected worker response while loading TTS model.');
	}
	return { loadMs: res.loadMs };
}

/** Synthesizes `text` into a playable WAV `Blob` + object URL in a background Web Worker. */
export async function synthesizeBrowserSpeech(
	modelId: string,
	device: BrowserTtsDevice,
	text: string,
	onProgress?: (progress: TtsLoadProgress) => void,
	options?: BrowserTtsSynthesisOptions,
): Promise<BrowserTtsSynthesisResult> {
	const trimmedId = modelId.trim();
	const trimmedText = text.trim();
	if (!trimmedId) {
		throw new Error('Please provide a Hugging Face ONNX TTS model ID.');
	}
	if (!trimmedText) {
		throw new Error('Enter some text to synthesize.');
	}
	if (device === 'webgpu' && !hasWebGpuSupport()) {
		throw new Error('WebGPU is not available in this browser; switch device to WASM.');
	}

	const engine = resolveTtsEngine(trimmedId, options?.engine);
	const res = await sendWorkerRequest(
		{
			type: 'synthesize',
			modelId: trimmedId,
			device,
			engine,
			text: trimmedText,
			options,
		},
		onProgress,
	);
	if (res.type !== 'synthesized') {
		throw new Error('Unexpected worker response while synthesizing speech.');
	}

	const samples = new Float32Array(res.audioBuffer);
	const audioBlob = encodePcmToWavBlob(samples, res.samplingRate);
	const audioUrl = URL.createObjectURL(audioBlob);
	const durationSeconds = res.samplingRate > 0 ? samples.length / res.samplingRate : 0;

	return {
		audioBlob,
		audioUrl,
		samplingRate: res.samplingRate,
		durationSeconds,
		synthesisMs: res.synthesisMs,
	};
}

/** Returns available Web Speech API voices for side-by-side comparison. */
export function listWebSpeechVoices(): SpeechSynthesisVoice[] {
	if (typeof window === 'undefined' || typeof window.speechSynthesis === 'undefined') {
		return [];
	}
	return window.speechSynthesis.getVoices();
}
