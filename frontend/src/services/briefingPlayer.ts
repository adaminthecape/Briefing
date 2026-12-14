import { isTtsSupported, speakText, stopSpeaking } from './tts.js';

export type PlaybackStatus = 'idle' | 'playing' | 'paused';

export interface SpeechSegment {
	index: number;
	text: string;
}

export interface BriefingPlayerCallbacks {
	onSectionChange?: (index: number) => void;
	onStatusChange?: (status: PlaybackStatus) => void;
	onFinish?: () => void;
}

/**
 * Manages section-by-section TTS playback with instant cancellation,
 * pause/resume from the current section, and speed changes.
 */
export class BriefingTtsPlayer {
	private segments: SpeechSegment[] = [];
	private currentPos = 0;
	private status: PlaybackStatus = 'idle';
	private rate = 1.0;
	private generation = 0;
	private callbacks: BriefingPlayerCallbacks;

	constructor(callbacks: BriefingPlayerCallbacks = {}) {
		this.callbacks = callbacks;
	}

	isSupported(): boolean {
		return isTtsSupported();
	}

	getStatus(): PlaybackStatus {
		return this.status;
	}

	getRate(): number {
		return this.rate;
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

	async playFrom(pos: number): Promise<void> {
		if (this.segments.length === 0) return;
		const safePos = Math.max(0, Math.min(pos, this.segments.length - 1));

		this.generation += 1;
		const gen = this.generation;
		stopSpeaking();

		this.currentPos = safePos;
		this.setStatus('playing');

		for (let i = safePos; i < this.segments.length; i += 1) {
			if (gen !== this.generation) return;
			const segment = this.segments[i];
			this.currentPos = i;
			this.callbacks.onSectionChange?.(segment.index);

			await speakText(segment.text, { rate: this.rate });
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
		stopSpeaking();
		this.setStatus('paused');
	}

	async resume(): Promise<void> {
		if (this.status === 'playing') return;
		await this.playFrom(this.currentPos);
	}

	stop(): void {
		this.generation += 1;
		stopSpeaking();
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

	private setStatus(next: PlaybackStatus): void {
		if (this.status !== next) {
			this.status = next;
			this.callbacks.onStatusChange?.(next);
		}
	}
}
