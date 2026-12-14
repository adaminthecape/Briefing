// Both the mic and the recognizer run at 16 kHz mono, which Whisper expects.
export const SPEECH_SAMPLE_RATE = 16000;

/** Copies little-endian float32 bytes into a new, aligned Float32Array. Pooled Buffers may be unaligned, so a view is not safe. */
export function bytesToFloat32(bytes: Uint8Array): Float32Array {
	const samples = new Float32Array(bytes.byteLength >> 2);
	new Uint8Array(samples.buffer).set(bytes.subarray(0, samples.byteLength));
	return samples;
}

export function concatFloat32(chunks: Float32Array[]): Float32Array {
	const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
	const samples = new Float32Array(total);
	let offset = 0;
	for (const chunk of chunks) {
		samples.set(chunk, offset);
		offset += chunk.length;
	}
	return samples;
}

export function float32ToBytes(samples: Float32Array): Buffer {
	return Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength);
}
