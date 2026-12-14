export interface SpeakOptions {
	rate?: number;
	pitch?: number;
	onStart?: () => void;
	onEnd?: () => void;
}

let currentGeneration = 0;
let speakingNow = false;

/** Returns true when the browser/WebView exposes Web Speech synthesis. */
export function isTtsSupported(): boolean {
	return (
		typeof window !== 'undefined' &&
		typeof window.speechSynthesis !== 'undefined' &&
		typeof SpeechSynthesisUtterance !== 'undefined'
	);
}

/** Returns true while a TTS utterance is actively playing. */
export function isSpeaking(): boolean {
	return speakingNow;
}

/** Stops any active or queued TTS playback immediately. */
export function stopSpeaking(): void {
	currentGeneration += 1;
	speakingNow = false;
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
