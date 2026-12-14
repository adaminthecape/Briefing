import { KOKORO_MODEL_ID, KOKORO_VOICES, synthesizeBrowserSpeech } from './browserTts.js';
import { hasWebGpuSupport } from './platform.js';

export interface SpeakOptions {
	rate?: number;
	pitch?: number;
	onStart?: () => void;
	onEnd?: () => void;
}

const WEBSPEECH_VOICE_ID = 'webspeech';

let currentGeneration = 0;
let speakingNow = false;
let activeAudio: HTMLAudioElement | null = null;
let activeAudioUrl: string | null = null;
let resolveActiveAudio: (() => void) | null = null;

function isKokoroSupported(): boolean {
	return typeof Worker !== 'undefined' && typeof Audio !== 'undefined';
}

function cleanupActiveAudio(): void {
	if (activeAudio) {
		activeAudio.onended = null;
		activeAudio.onerror = null;
		try {
			activeAudio.pause();
		} catch {
			// Ignore audio pause errors
		}
		activeAudio = null;
	}
	if (activeAudioUrl) {
		URL.revokeObjectURL(activeAudioUrl);
		activeAudioUrl = null;
	}
	if (resolveActiveAudio) {
		const resolve = resolveActiveAudio;
		resolveActiveAudio = null;
		resolve();
	}
}

/** Returns true when the browser/WebView exposes Web Speech synthesis. */
export function isTtsSupported(): boolean {
	return (
		typeof window !== 'undefined' &&
		typeof window.speechSynthesis !== 'undefined' &&
		typeof SpeechSynthesisUtterance !== 'undefined'
	);
}

/** Returns true when either neural Kokoro TTS or Web Speech synthesis is available. */
export function isAnyTtsSupported(): boolean {
	return isKokoroSupported() || isTtsSupported();
}

/** Returns true while a TTS utterance is actively playing. */
export function isSpeaking(): boolean {
	return speakingNow;
}

/** Stops any active or queued TTS playback immediately. */
export function stopSpeaking(): void {
	currentGeneration += 1;
	speakingNow = false;
	cleanupActiveAudio();
	if (isTtsSupported()) {
		try {
			window.speechSynthesis.cancel();
		} catch {
			// Ignore WebView cancel errors
		}
	}
}

/**
 * Speaks `text` aloud using Web Speech synthesis.
 * Resolves when playback finishes, is cancelled, or if TTS is unavailable.
 */
export function speakText(text: string, options: SpeakOptions = {}): Promise<void> {
	const trimmed = text.trim();
	if (!trimmed || !isTtsSupported()) {
		return Promise.resolve();
	}

	stopSpeaking();
	const gen = ++currentGeneration;

	return new Promise<void>((resolve) => {
		const utterance = new SpeechSynthesisUtterance(trimmed);
		if (options.rate !== undefined) {
			utterance.rate = Math.min(2, Math.max(0.5, options.rate));
		}
		if (options.pitch !== undefined) {
			utterance.pitch = Math.min(2, Math.max(0.5, options.pitch));
		}

		let settled = false;
		let safetyTimer: ReturnType<typeof setTimeout> | null = null;

		const finish = () => {
			if (settled) return;
			settled = true;
			if (safetyTimer !== null) {
				clearTimeout(safetyTimer);
				safetyTimer = null;
			}
			if (gen === currentGeneration) {
				speakingNow = false;
			}
			options.onEnd?.();
			resolve();
		};

		utterance.onstart = () => {
			if (gen !== currentGeneration) return;
			speakingNow = true;
			options.onStart?.();
		};

		utterance.onend = finish;
		utterance.onerror = finish;

		// Safety fallback in case a WebView drops the onend event
		const estimatedMs = Math.max(4000, trimmed.length * 95);
		safetyTimer = setTimeout(finish, estimatedMs);

		try {
			speakingNow = true;
			options.onStart?.();
			window.speechSynthesis.speak(utterance);
		} catch {
			finish();
		}
	});
}

/**
 * Speaks `text` using the specified voice model (Kokoro neural TTS or Web Speech fallback).
 */
export async function speakWithVoice(
	text: string,
	voiceId: string,
	options: SpeakOptions = {},
): Promise<void> {
	const trimmed = text.trim();
	if (!trimmed) {
		return;
	}

	const useKokoro =
		voiceId !== WEBSPEECH_VOICE_ID &&
		isKokoroSupported() &&
		KOKORO_VOICES.some((v) => v.id === voiceId);

	if (!useKokoro) {
		await speakText(trimmed, options);
		return;
	}

	stopSpeaking();
	const gen = ++currentGeneration;
	speakingNow = true;
	options.onStart?.();

	try {
		const device = hasWebGpuSupport() ? 'webgpu' : 'wasm';
		const result = await synthesizeBrowserSpeech(
			KOKORO_MODEL_ID,
			device,
			trimmed,
			undefined,
			{
				engine: 'kokoro',
				voice: voiceId,
				speed: options.rate,
			},
		);

		if (gen !== currentGeneration) {
			URL.revokeObjectURL(result.audioUrl);
			return;
		}

		await new Promise<void>((resolve) => {
			const audio = new Audio(result.audioUrl);
			if (options.rate !== undefined) {
				audio.playbackRate = Math.min(2, Math.max(0.5, options.rate));
			}
			activeAudio = audio;
			activeAudioUrl = result.audioUrl;

			let settled = false;
			const finish = () => {
				if (settled) return;
				settled = true;
				if (activeAudio === audio) {
					activeAudio = null;
				}
				if (activeAudioUrl === result.audioUrl) {
					URL.revokeObjectURL(result.audioUrl);
					activeAudioUrl = null;
				}
				resolveActiveAudio = null;
				if (gen === currentGeneration) {
					speakingNow = false;
				}
				options.onEnd?.();
				resolve();
			};

			resolveActiveAudio = finish;
			audio.onended = finish;
			audio.onerror = finish;
			void audio.play().catch(finish);
		});
	} catch {
		if (gen === currentGeneration) {
			speakingNow = false;
			options.onEnd?.();
			if (isTtsSupported()) {
				await speakText(trimmed, options);
			}
		}
	}
}
