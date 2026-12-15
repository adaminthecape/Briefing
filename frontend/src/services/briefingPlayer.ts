import {
	BrowserTtsTimeoutError,
	KOKORO_MODEL_ID,
	KOKORO_VOICES,
	synthesizeBrowserSpeech,
	terminateBrowserTtsWorker,
	type BrowserTtsDevice,
	type BrowserTtsSynthesisResult,
} from './browserTts.js';
import { resolvePreferredTtsDevice, shouldDefaultToKokoro } from './platform.js';
import { isTtsSupported, speakText, stopSpeaking, unlockAudioElement } from './tts.js';

export type PlaybackStatus = 'idle' | 'playing' | 'paused';

export const WEBSPEECH_VOICE_ID = 'webspeech';

export interface SpeechSegment {
	index: number;
	text: string;
}

/**
 * Splits long text into sentence-aligned chunks up to `maxChars` so neural TTS
 * starts playing faster and uses less memory per inference pass.
 */
export function splitTextIntoSpeechChunks(text: string, maxChars = 240): string[] {
	const normalized = text.replace(/\s+/g, ' ').trim();
	if (!normalized) {
		return [];
	}
	if (normalized.length <= maxChars) {
		return [normalized];
	}

	const sentences = normalized.split(/(?<=[.!?])\s+/).filter(Boolean);
	const chunks: string[] = [];

	for (const sentence of sentences) {
		if (sentence.length > maxChars) {
			const words = sentence.split(/\s+/);
			let current = '';
			for (const word of words) {
				if (current && current.length + 1 + word.length > maxChars) {
					chunks.push(current);
					current = word;
				} else {
					current = current ? `${current} ${word}` : word;
				}
			}
			if (current) {
				chunks.push(current);
			}
			continue;
		}

		const last = chunks[chunks.length - 1];
		if (last && last.length + 1 + sentence.length <= maxChars) {
			chunks[chunks.length - 1] = `${last} ${sentence}`;
		} else {
			chunks.push(sentence);
		}
	}

	return chunks;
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
	onVoiceFallback?: (voiceId: string) => void;
	onFinish?: () => void;
}

interface PrefetchedSegment {
	pos: number;
	voice: string;
	rate: number;
	promise: Promise<BrowserTtsSynthesisResult | null>;
}

function isKokoroSupported(): boolean {
	return typeof Worker !== 'undefined' && typeof Audio !== 'undefined';
}

function isValidKokoroVoice(voiceId: string): boolean {
	return KOKORO_VOICES.some((v) => v.id === voiceId);
}

function getDefaultPlayerVoice(): string {
	if (isKokoroSupported() && shouldDefaultToKokoro()) {
		return KOKORO_VOICES[0].id;
	}
	if (isTtsSupported()) {
		return WEBSPEECH_VOICE_ID;
	}
	return isKokoroSupported() ? KOKORO_VOICES[0].id : WEBSPEECH_VOICE_ID;
}

/**
 * Manages section-by-section TTS playback (Kokoro in-browser neural TTS or Web Speech)
 * with instant cancellation, pause/resume from the current section, voice selection,
 * speed changes, mobile autoplay unlock, timeout fallback, and next-segment prefetching.
 */
export class BriefingTtsPlayer {
	private segments: SpeechSegment[] = [];
	private currentPos = 0;
	private status: PlaybackStatus = 'idle';
	private rate = 1.0;
	private voice: string = getDefaultPlayerVoice();
	private generation = 0;
	private sharedAudio: HTMLAudioElement | null = null;
	private currentAudio: HTMLAudioElement | null = null;
	private currentAudioUrl: string | null = null;
	private resolveActiveAudio: (() => void) | null = null;
	private synthesisInFlight = false;
	private prefetched: PrefetchedSegment | null = null;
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
		this.discardPrefetch();
		if (this.status === 'playing') {
			void this.playFrom(this.currentPos);
		}
	}

	setVoice(voice: string): void {
		const nextVoice =
			voice === WEBSPEECH_VOICE_ID || isValidKokoroVoice(voice)
				? voice
				: getDefaultPlayerVoice();
		if (this.voice === nextVoice) return;
		this.voice = nextVoice;
		this.discardPrefetch();
		if (nextVoice === WEBSPEECH_VOICE_ID && this.synthesisInFlight) {
			this.synthesisInFlight = false;
			terminateBrowserTtsWorker('Switched to System Voice.');
		}
		if (this.status === 'playing') {
			void this.playFrom(this.currentPos);
		}
	}

	/** Starts playback from the first segment belonging to `sectionIndex`. */
	async playFromSection(sectionIndex: number): Promise<void> {
		if (this.segments.length === 0) return;
		const matchedPos = this.segments.findIndex((seg) => seg.index === sectionIndex);
		await this.playFrom(matchedPos >= 0 ? matchedPos : sectionIndex);
	}

	async playFrom(pos: number): Promise<void> {
		if (this.segments.length === 0) return;
		const safePos = Math.max(0, Math.min(pos, this.segments.length - 1));

		// Unlock reusable audio element synchronously inside the Play click gesture
		if (this.voice !== WEBSPEECH_VOICE_ID && isKokoroSupported()) {
			this.sharedAudio = unlockAudioElement(this.sharedAudio);
		}

		this.generation += 1;
		const gen = this.generation;
		this.discardPrefetch();
		this.stopActiveAudio(true);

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
				await this.playKokoroSegment(i, segment.text, gen);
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
		this.discardPrefetch();
		this.stopActiveAudio(true);
		this.clearSynthesisState();
		this.setStatus('paused');
	}

	async resume(): Promise<void> {
		if (this.status === 'playing') return;
		await this.playFrom(this.currentPos);
	}

	stop(): void {
		this.generation += 1;
		this.discardPrefetch();
		this.stopActiveAudio(true);
		this.clearSynthesisState();
		this.currentPos = 0;
		this.setStatus('idle');
	}

	async next(): Promise<void> {
		if (this.segments.length === 0) return;
		const currentSection = this.segments[this.currentPos]?.index ?? 0;
		const nextSectionPos = this.segments.findIndex(
			(seg, idx) => idx > this.currentPos && seg.index !== currentSection,
		);
		const nextPos =
			nextSectionPos >= 0
				? nextSectionPos
				: Math.min(this.segments.length - 1, this.currentPos + 1);
		await this.playFrom(nextPos);
	}

	async prev(): Promise<void> {
		if (this.segments.length === 0) return;
		const currentSection = this.segments[this.currentPos]?.index ?? 0;
		let prevSectionIndex: number | null = null;
		for (let i = this.currentPos - 1; i >= 0; i -= 1) {
			if (this.segments[i].index !== currentSection) {
				prevSectionIndex = this.segments[i].index;
				break;
			}
		}
		if (prevSectionIndex !== null) {
			await this.playFromSection(prevSectionIndex);
			return;
		}
		const prevPos = Math.max(0, this.currentPos - 1);
		await this.playFrom(prevPos);
	}

	private prefetchSegment(nextPos: number, device: BrowserTtsDevice, gen: number): void {
		if (nextPos >= this.segments.length) return;
		if (this.voice === WEBSPEECH_VOICE_ID) return;
		const nextSegment = this.segments[nextPos];
		if (!nextSegment || !nextSegment.text.trim()) return;

		const voice = this.voice;
		const rate = this.rate;
		const promise = synthesizeBrowserSpeech(KOKORO_MODEL_ID, device, nextSegment.text, undefined, {
			engine: 'kokoro',
			voice,
			speed: rate,
		})
			.then((res) => {
				if (gen !== this.generation) {
					URL.revokeObjectURL(res.audioUrl);
					return null;
				}
				return res;
			})
			.catch(() => null);

		this.prefetched = { pos: nextPos, voice, rate, promise };
	}

	private discardPrefetch(): void {
		const pending = this.prefetched;
		this.prefetched = null;
		if (pending) {
			void pending.promise.then((res) => {
				if (res?.audioUrl) {
					URL.revokeObjectURL(res.audioUrl);
				}
			});
		}
	}

	private async playKokoroSegment(pos: number, text: string, gen: number): Promise<void> {
		const device: BrowserTtsDevice = await resolvePreferredTtsDevice();
		if (gen !== this.generation) return;

		// Check if this segment was already prefetched while the previous segment played
		let result: BrowserTtsSynthesisResult | null = null;
		if (
			this.prefetched &&
			this.prefetched.pos === pos &&
			this.prefetched.voice === this.voice &&
			this.prefetched.rate === this.rate
		) {
			const prefetched = this.prefetched;
			this.prefetched = null;
			this.callbacks.onSynthesisStateChange?.({
				active: true,
				label: 'Synthesizing audio…',
				progress: null,
			});
			result = await prefetched.promise;
			if (gen !== this.generation) {
				if (result?.audioUrl) {
					URL.revokeObjectURL(result.audioUrl);
				}
				return;
			}
		}

		try {
			if (!result) {
				this.callbacks.onSynthesisStateChange?.({
					active: true,
					label: 'Preparing Kokoro voice…',
					progress: null,
				});
				this.synthesisInFlight = true;
				result = await synthesizeBrowserSpeech(
					KOKORO_MODEL_ID,
					device,
					text,
					(progress) => {
						if (gen !== this.generation) return;
						if (progress.status === 'synthesizing') {
							this.callbacks.onSynthesisStateChange?.({
								active: true,
								label: 'Synthesizing audio…',
								progress: null,
							});
							return;
						}
						const pct =
							typeof progress.progress === 'number'
								? Math.min(100, Math.max(0, Math.round(progress.progress)))
								: null;
						this.callbacks.onSynthesisStateChange?.({
							active: true,
							label: pct !== null ? `Loading Kokoro voice (${pct}%)…` : 'Preparing Kokoro voice…',
							progress: pct,
						});
					},
					{
						engine: 'kokoro',
						voice: this.voice,
						speed: this.rate,
					},
				);
				this.synthesisInFlight = false;
			}

			if (gen !== this.generation) {
				URL.revokeObjectURL(result.audioUrl);
				return;
			}

			this.clearSynthesisState();
			// Start synthesizing the next segment in the background while this one plays
			this.prefetchSegment(pos + 1, device, gen);
			await this.playAudioUrl(result.audioUrl, gen);
		} catch (err) {
			this.synthesisInFlight = false;
			this.clearSynthesisState();
			if (gen !== this.generation) return;

			const isTimeout = err instanceof BrowserTtsTimeoutError;
			const message = err instanceof Error ? err.message : String(err);

			if (isTtsSupported()) {
				this.voice = WEBSPEECH_VOICE_ID;
				this.callbacks.onVoiceFallback?.(WEBSPEECH_VOICE_ID);
				this.callbacks.onError?.(
					isTimeout
						? 'Kokoro neural voice was too slow on this device. Switched to System Voice.'
						: `Kokoro playback failed (${message}). Switched to System Voice.`,
				);
				await speakText(text, { rate: this.rate });
			} else {
				this.callbacks.onError?.(`Kokoro playback failed (${message}).`);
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

			const audio = this.sharedAudio ?? new Audio();
			audio.muted = false;
			audio.src = url;
			this.currentAudio = audio;
			this.currentAudioUrl = url;

			let settled = false;
			const finish = () => {
				if (settled) return;
				settled = true;
				audio.onended = null;
				audio.onerror = null;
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
			audio.onended = finish;
			audio.onerror = finish;

			void audio.play().catch((err) => {
				if (gen === this.generation && err instanceof Error && err.name === 'NotAllowedError') {
					this.callbacks.onError?.(
						'Audio playback was blocked by the browser. Tap Play again or switch to System Voice.',
					);
				}
				finish();
			});
		});
	}

	private stopActiveAudio(terminateWorker = false): void {
		stopSpeaking();
		if (terminateWorker && this.synthesisInFlight) {
			this.synthesisInFlight = false;
			terminateBrowserTtsWorker('Playback stopped.');
		}
		if (this.currentAudio) {
			this.currentAudio.onended = null;
			this.currentAudio.onerror = null;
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
