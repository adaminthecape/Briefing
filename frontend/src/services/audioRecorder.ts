export const TARGET_SAMPLE_RATE = 16000;

export interface AudioRecording {
	/** Stops microphone capture and returns 16 kHz mono float32 PCM samples. */
	stop(): Promise<Float32Array>;
	/** Aborts capture and releases microphone resources without returning audio. */
	cancel(): void;
}

function mergeChunks(chunks: Float32Array[]): Float32Array {
	const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
	const merged = new Float32Array(total);
	let offset = 0;
	for (const chunk of chunks) {
		merged.set(chunk, offset);
		offset += chunk.length;
	}
	return merged;
}

/** Resamples mono float32 PCM from `sourceRate` to `targetRate` via linear interpolation. */
export function resampleTo16k(samples: Float32Array, sourceRate: number): Float32Array {
	if (sourceRate === TARGET_SAMPLE_RATE || samples.length === 0) {
		return samples;
	}
	const ratio = sourceRate / TARGET_SAMPLE_RATE;
	const outLength = Math.max(1, Math.floor(samples.length / ratio));
	const out = new Float32Array(outLength);
	for (let i = 0; i < outLength; i++) {
		const srcPos = i * ratio;
		const idx = Math.floor(srcPos);
		const frac = srcPos - idx;
		const s0 = samples[idx] ?? 0;
		const s1 = samples[Math.min(idx + 1, samples.length - 1)] ?? s0;
		out[i] = s0 + (s1 - s0) * frac;
	}
	return out;
}

/**
 * Captures microphone audio in the WebView (Windows, Linux, Android) and returns
 * 16 kHz mono float32 PCM suitable for Whisper.
 */
export async function startAudioRecording(): Promise<AudioRecording> {
	if (!navigator.mediaDevices?.getUserMedia) {
		throw new Error('Microphone capture is not supported in this WebView.');
	}

	const stream = await navigator.mediaDevices.getUserMedia({
		audio: {
			channelCount: 1,
			echoCancellation: true,
			noiseSuppression: true,
		},
	});

	const AudioCtx =
		window.AudioContext ||
		(window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
	const ctx = new AudioCtx({ sampleRate: TARGET_SAMPLE_RATE });
	if (ctx.state === 'suspended') {
		await ctx.resume();
	}

	const source = ctx.createMediaStreamSource(stream);
	const processor = ctx.createScriptProcessor(4096, 1, 1);
	const silentGain = ctx.createGain();
	silentGain.gain.value = 0;

	const chunks: Float32Array[] = [];
	let closed = false;

	processor.onaudioprocess = (event: AudioProcessingEvent) => {
		if (closed) return;
		const input = event.inputBuffer.getChannelData(0);
		chunks.push(new Float32Array(input));
	};

	source.connect(processor);
	processor.connect(silentGain);
	silentGain.connect(ctx.destination);

	const cleanup = async () => {
		if (closed) return;
		closed = true;
		processor.onaudioprocess = null;
		processor.disconnect();
		source.disconnect();
		silentGain.disconnect();
		for (const track of stream.getTracks()) {
			track.stop();
		}
		await ctx.close().catch(() => {});
	};

	return {
		async stop() {
			const actualRate = ctx.sampleRate;
			await cleanup();
			return resampleTo16k(mergeChunks(chunks), actualRate);
		},
		cancel() {
			void cleanup();
		},
	};
}
