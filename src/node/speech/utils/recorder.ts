import { SPEECH_SAMPLE_RATE, bytesToFloat32, concatFloat32 } from './audio.js';

export interface Recording {
	/** Closes the microphone and returns everything captured. */
	stop: () => Promise<Float32Array>;
}

export async function startRecording(): Promise<Recording> {
	const { Microphone } = await import('decibri');
	const mic = await Microphone.open({
		sampleRate: SPEECH_SAMPLE_RATE,
		channels: 1,
		dtype: 'float32',
	});
	const chunks: Float32Array[] = [];
	let failure: Error | undefined;

	mic.on('data', (chunk: Buffer) => chunks.push(bytesToFloat32(chunk)));
	mic.on('error', (err: Error) => {
		failure = err;
		mic.stop();
	});

	return {
		async stop() {
			mic.stop();
			if (failure) throw failure;
			return concatFloat32(chunks);
		},
	};
}
