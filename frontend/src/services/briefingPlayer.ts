import {
	KOKORO_MODEL_ID,
	KOKORO_VOICES,
	synthesizeBrowserSpeech,
	type BrowserTtsDevice,
} from './browserTts.js';
import { hasWebGpuSupport } from './platform.js';
import { isTtsSupported, speakText, stopSpeaking } from './tts.js';

export type PlaybackStatus = 'idle' | 'playing' | 'paused';

export const WEBSPEECH_VOICE_ID = 'webspeech';

export interface SpeechSegment {
	index: number;
	text: string;
}

export interface SynthesisState {
	active: boolean;
	label: string | null;
	progress: number | null;
}

export interface BriefingPlayerCallbacks {
	onSectionChange?: (index: number) => void;
	onStatusChange?: (status: PlaybackStatus) => void;
	onSynthesisStateChange?: (state: SynthesisState) => void;
	onError?: (message: string) => void;
	onFinish?: () => void;
}

function isKokoroSupported(): boolean {
	return typeof Worker !== 'undefined' && typeof Audio !== 'undefined';
}

function isValidKokoroVoice(voiceId: string): boolean {
	return KOKORO_VOICES.some((v) => v.id === voiceId);
}

/**
 * Manages section-by-section TTS playback (Kokoro in-browser neural TTS or Web Speech)
 * with instant cancellation, pause/resume from the current section, voice selection, and speed changes.
 */
export class BriefingTtsPlayer {
	private segments: SpeechSegment[] = [];
	private currentPos = 0;
	private status: PlaybackStatus = 'idle';
	private rate = 1.0;
	private voice: string = isKokoroSupported() ? KOKORO_VOICES[0].id : WEBSPEECH_VOICE_ID;
	private generation = 0;
	private currentAudio: HTMLAudioElement | null = null;
	private currentAudioUrl: string | null = null;
	private resolveActiveAudio: (() => void) | null = null;
	private callbacks: BriefingPlayerCallbacks;

	constructor(callbacks: BriefingPlayerCallbacks = {}) {
		this.callbacks = callbacks;
	}

	isSupported(): boolean {
		return isKokoroSupported() || isTtsSupported();
	}

	getStatus(): PlaybackStatus {
		return this.status;
	}

	getRate(): number {
		return this.rate;
	}

	getVoice(): string {
		return this.voice;
	}

	setSegments(segments: SpeechSegment[]): void {
		this.stop();
		this.segments = segments;
		this.currentPos = 0;
	}

	setRate(rate: number): void {
		const clamped = Math.min(1.75, Math.max(0.75, rate));
		this.rate = clamped;
		if (this.status === 'playing') {
			void this.playFrom(this.currentPos);
		}
	}

	setVoice(voice: string): void {
		const nextVoice =
			voice === WEBSPEECH_VOICE_ID || isValidKokoroVoice(voice)
				? voice
				: isKokoroSupported()
					? KOKORO_VOICES[0].id
					: WEBSPEECH_VOICE_ID;
		if (this.voice === nextVoice) return;
		this.voice = nextVoice;
		if (this.status === 'playing') {
			void this.playFrom(this.currentPos);
		}
	}

	async playFrom(pos: number): Promise<void> {
		if (this.segments.length === 0) return;
		const safePos = Math.max(0, Math.min(pos, this.segments.length - 1));

		this.generation += 1;
		const gen = this.generation;
		this.stopActiveAudio();

		this.currentPos = safePos;
		this.setStatus('playing');

		for (let i = safePos; i < this.segments.length; i += 1) {
			if (gen !== this.generation) return;
			const segment = this.segments[i];
			this.currentPos = i;
			this.callbacks.onSectionChange?.(segment.index);

			if (this.voice === WEBSPEECH_VOICE_ID || !isKokoroSupported()) {
				await speakText(segment.text, { rate: this.rate });
			} else {
				await this.playKokoroSegment(segment.text, gen);
			}
			if (gen !== this.generation) return;
		}

		if (gen === this.generation) {
			this.setStatus('idle');
			this.currentPos = 0;
			this.callbacks.onFinish?.();
		}
	}

	pause(): void {
		if (this.status !== 'playing') return;
		this.generation += 1;
		this.stopActiveAudio();
		this.clearSynthesisState();
		this.setStatus('paused');
	}

	async resume(): Promise<void> {
		if (this.status === 'playing') return;
		await this.playFrom(this.currentPos);
	}

	stop(): void {
		this.generation += 1;
		this.stopActiveAudio();
		this.clearSynthesisState();
		this.currentPos = 0;
		this.setStatus('idle');
	}

	async next(): Promise<void> {
		if (this.segments.length === 0) return;
		const nextPos = Math.min(this.segments.length - 1, this.currentPos + 1);
		await this.playFrom(nextPos);
	}

	async prev(): Promise<void> {
		if (this.segments.length === 0) return;
		const prevPos = Math.max(0, this.currentPos - 1);
		await this.playFrom(prevPos);
	}

	private async playKokoroSegment(text: string, gen: number): Promise<void> {
		const device: BrowserTtsDevice = hasWebGpuSupport() ? 'webgpu' : 'wasm';
		this.callbacks.onSynthesisStateChange?.({
			active: true,
			label: 'Preparing Kokoro voice…',
			progress: null,
		});

		try {
			const result = await synthesizeBrowserSpeech(
				KOKORO_MODEL_ID,
				device,
				text,
				(progress) => {
					if (gen !== this.generation) return;
					const pct =
						typeof progress.progress === 'number'
							? Math.min(100, Math.max(0, Math.round(progress.progress)))
							: null;
					this.callbacks.onSynthesisStateChange?.({
						active: true,
						label: pct !== null ? `Loading Kokoro voice (${pct}%)…` : 'Synthesizing audio…',
						progress: pct,
					});
				},
				{
					engine: 'kokoro',
					voice: this.voice,
					speed: this.rate,
				},
			);

			if (gen !== this.generation) {
				URL.revokeObjectURL(result.audioUrl);
				return;
			}

			this.clearSynthesisState();
			await this.playAudioUrl(result.audioUrl, gen);
		} catch (err) {
			this.clearSynthesisState();
			if (gen !== this.generation) return;
			const message = err instanceof Error ? err.message : String(err);
			this.callbacks.onError?.(`Kokoro playback failed (${message}).`);
			if (isTtsSupported()) {
				await speakText(text, { rate: this.rate });
			}
		}
	}

	private playAudioUrl(url: string, gen: number): Promise<void> {
		return new Promise<void>((resolve) => {
			if (gen !== this.generation) {
				URL.revokeObjectURL(url);
				resolve();
				return;
			}

			const audio = new Audio(url);
			this.currentAudio = audio;
			this.currentAudioUrl = url;

			let settled = false;
			const finish = () => {
				if (settled) return;
				settled = true;
				if (this.currentAudio === audio) {
					this.currentAudio = null;
				}
				if (this.currentAudioUrl === url) {
					this.currentAudioUrl = null;
				}
				this.resolveActiveAudio = null;
				URL.revokeObjectURL(url);
				resolve();
			};

			this.resolveActiveAudio = finish;
			audio.addEventListener('ended', finish, { once: true });
			audio.addEventListener('error', finish, { once: true });

			void audio.play().catch(() => {
				finish();
			});
		});
	}

	private stopActiveAudio(): void {
		stopSpeaking();
		if (this.currentAudio) {
			try {
				this.currentAudio.pause();
			} catch {
				// Ignore pause errors
			}
			this.currentAudio = null;
		}
		if (this.resolveActiveAudio) {
			this.resolveActiveAudio();
			this.resolveActiveAudio = null;
		}
		if (this.currentAudioUrl) {
			URL.revokeObjectURL(this.currentAudioUrl);
			this.currentAudioUrl = null;
		}
	}

	private clearSynthesisState(): void {
		this.callbacks.onSynthesisStateChange?.({
			active: false,
			label: null,
			progress: null,
		});
	}

	private setStatus(next: PlaybackStatus): void {
		if (this.status !== next) {
			this.status = next;
			this.callbacks.onStatusChange?.(next);
		}
	}
}
