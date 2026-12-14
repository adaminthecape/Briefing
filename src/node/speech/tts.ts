import { join } from 'node:path';
import type { OfflineTts } from 'sherpa-onnx-node';
import type { Speaker } from 'decibri';
import { voiceSid, type VoiceName } from '../../core/speech/voices.js';
import { float32ToBytes } from './utils/audio.js';
import { idleEngine } from './utils/idle-engine.js';

export interface VoicePreference {
	speaker: VoiceName;
	speed: number;
}

export interface Synthesizer {
	/** Synthesizes the text and plays it. Resolves when playback ends or is stopped. */
	speak(text: string): Promise<void>;
	stop(): void;
	isSpeaking(): boolean;
}

interface Playback {
	speaker: Speaker;
	cancel: () => void;
}

/**
 * Returns a synthesizer for the Kokoro model in `modelsDir`. The voice is read on each
 * `speak` call, so setting changes apply to the next read-aloud.
 */
export function createSynthesizer(
	modelsDir: string,
	loadVoice: () => Promise<VoicePreference>,
): Synthesizer {
	const kokoroDir = join(modelsDir, 'kokoro');
	// sherpa and decibri load native code, so they are imported only when speech is used.
	const engine = idleEngine(async () => {
		const { default: sherpa } = await import('sherpa-onnx-node');
		return sherpa.OfflineTts.createAsync({
			model: {
				kokoro: {
					model: join(kokoroDir, 'kokoro.onnx'),
					voices: join(kokoroDir, 'voices.bin'),
					tokens: join(kokoroDir, 'tokens.txt'),
					dataDir: join(kokoroDir, 'espeak-ng-data'),
					lang: 'en-us',
				},
				numThreads: 2,
				provider: 'cpu',
				debug: false,
			},
		});
	});

	let playback: Playback | undefined;
	// Bumped on every speak and stop, so a slow synthesis that was superseded does not start playing.
	let generation = 0;

	function stop(): void {
		generation++;
		const current = playback;
		playback = undefined;
		current?.cancel();
	}

	async function speak(text: string): Promise<void> {
		stop();
		const id = ++generation;

		const voice = await loadVoice();
		const audio = await engine.use((tts: OfflineTts) =>
			tts.generateAsync({
				text,
				sid: voiceSid(voice.speaker),
				speed: voice.speed,
			}),
		);
		if (id !== generation) return;

		const { Speaker } = await import('decibri');
		const speaker = await Speaker.open({
			sampleRate: audio.sampleRate,
			channels: 1,
			dtype: 'float32',
		});
		let cancel = () => {};
		const cancelled = new Promise<void>((resolve) => (cancel = resolve));
		playback = { speaker, cancel };

		try {
			speaker.write(float32ToBytes(audio.samples));
			await Promise.race([speaker.drainAsync(), cancelled]);
		} finally {
			speaker.stop();
			if (playback?.speaker === speaker) playback = undefined;
		}
	}

	return {
		speak,
		stop,
		isSpeaking: () => playback !== undefined,
	};
}
