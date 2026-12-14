import type { UnlistenFn } from '@tauri-apps/api/event';
import {
	checkPermission,
	isAvailable,
	onError,
	onResult,
	onStateChange,
	requestPermission,
	startListening,
	stopListening,
	type SttError,
} from 'tauri-plugin-stt-api';
import type { NativeSttAdapter, NativeSttSession } from '../../core/ports.js';

/**
 * Tauri Android `SpeechRecognizer` implementation of `NativeSttAdapter`
 * backed by `tauri-plugin-stt-api`.
 */
export class TauriNativeSttAdapter implements NativeSttAdapter {
	async startSession(): Promise<NativeSttSession> {
		const availability = await isAvailable();
		if (!availability.available) {
			throw new Error(
				availability.reason || 'Speech recognition is not available on this Android device.',
			);
		}

		let perms = await checkPermission();
		if (perms.microphone !== 'granted' || perms.speechRecognition !== 'granted') {
			perms = await requestPermission();
		}
		if (perms.microphone !== 'granted') {
			throw new Error('Microphone permission is required for voice dictation.');
		}

		let latestTranscript = '';
		let settled = false;
		let sessionError: SttError | null = null;
		let resolvePending: ((transcript: string) => void) | null = null;
		let rejectPending: ((err: Error) => void) | null = null;

		const unlisteners: UnlistenFn[] = [];
		const cleanup = () => {
			for (const unlisten of unlisteners.splice(0)) {
				try {
					unlisten();
				} catch {
					// ignore unlisten failures
				}
			}
		};

		const finishSuccess = (text: string) => {
			if (settled) return;
			settled = true;
			cleanup();
			resolvePending?.(text);
		};

		const finishError = (err: Error) => {
			if (settled) return;
			settled = true;
			cleanup();
			rejectPending?.(err);
		};

		try {
			unlisteners.push(
				await onResult((result) => {
					if (result.transcript) {
						latestTranscript = result.transcript;
					}
					if (result.isFinal && resolvePending) {
						finishSuccess(latestTranscript);
					}
				}),
			);

			unlisteners.push(
				await onError((err) => {
					sessionError = err;
					if (err.code === 'NO_SPEECH' || err.code === 'CANCELLED') {
						if (resolvePending) {
							finishSuccess(latestTranscript);
						}
						return;
					}
					if (rejectPending) {
						finishError(new Error(err.message || `Speech recognition error (${err.code})`));
					}
				}),
			);

			unlisteners.push(
				await onStateChange((ev) => {
					if (ev.state === 'idle' && resolvePending) {
						finishSuccess(latestTranscript);
					}
				}),
			);

			await startListening({
				interimResults: true,
				continuous: false,
			});
		} catch (err) {
			cleanup();
			throw err;
		}

		return {
			async stop(): Promise<string> {
				if (sessionError) {
					cleanup();
					if (sessionError.code === 'NO_SPEECH' || sessionError.code === 'CANCELLED') {
						return latestTranscript;
					}
					throw new Error(
						sessionError.message || `Speech recognition error (${sessionError.code})`,
					);
				}

				return await new Promise<string>((resolve, reject) => {
					resolvePending = resolve;
					rejectPending = reject;

					const timer = setTimeout(() => {
						finishSuccess(latestTranscript);
					}, 2500);

					const origResolve = resolvePending;
					resolvePending = (text: string) => {
						clearTimeout(timer);
						origResolve(text);
					};
					const origReject = rejectPending;
					rejectPending = (err: Error) => {
						clearTimeout(timer);
						origReject(err);
					};

					stopListening().catch((err) => {
						const message = err instanceof Error ? err.message : String(err);
						// If SpeechRecognizer already stopped (e.g. end of speech), return what we have
						if (/not listening/i.test(message)) {
							finishSuccess(latestTranscript);
						} else {
							finishError(err instanceof Error ? err : new Error(message));
						}
					});
				});
			},
			cancel(): void {
				settled = true;
				cleanup();
				void stopListening().catch(() => {});
			},
		};
	}
}
