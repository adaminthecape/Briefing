import { describe, expect, it, vi, afterEach } from 'vitest';
import { bytesToFloat32, concatFloat32, float32ToBytes } from '../src/node/speech/utils/audio.js';
import { idleEngine } from '../src/node/speech/utils/idle-engine.js';

describe('idleEngine', () => {
	afterEach(() => {
		vi.useRealTimers();
	});

	it('loads once and reuses the engine while it is in use', async () => {
		vi.useFakeTimers();
		const load = vi.fn(async () => ({ id: 1 }));
		const engine = idleEngine(load, 1000);

		await engine.use(async (e) => e.id);
		await vi.advanceTimersByTimeAsync(500);
		await engine.use(async (e) => e.id);

		expect(load).toHaveBeenCalledTimes(1);
	});

	it('drops the engine after it has been idle, then loads it again', async () => {
		vi.useFakeTimers();
		const load = vi.fn(async () => ({}));
		const engine = idleEngine(load, 1000);

		await engine.use(async () => undefined);
		await vi.advanceTimersByTimeAsync(1000);
		await engine.use(async () => undefined);

		expect(load).toHaveBeenCalledTimes(2);
	});

	it('does not unload while a use is still running', async () => {
		vi.useFakeTimers();
		const load = vi.fn(async () => ({}));
		const engine = idleEngine(load, 1000);

		const running = engine.use(() => new Promise<void>((resolve) => setTimeout(resolve, 5000)));
		await vi.advanceTimersByTimeAsync(4000);
		await vi.advanceTimersByTimeAsync(1000);
		await running;
		await engine.use(async () => undefined);

		expect(load).toHaveBeenCalledTimes(1);
	});

	it('retries a load that failed', async () => {
		const load = vi
			.fn<() => Promise<object>>()
			.mockRejectedValueOnce(new Error('missing model'))
			.mockResolvedValueOnce({});
		const engine = idleEngine(load, 1000);

		await expect(engine.use(async () => undefined)).rejects.toThrow('missing model');
		await engine.use(async () => undefined);

		expect(load).toHaveBeenCalledTimes(2);
	});
});

describe('speech audio helpers', () => {
	it('reads float32 bytes that start at an unaligned offset', () => {
		const original = new Float32Array([0.25, -0.5, 1]);
		const padded = Buffer.concat([Buffer.from([0xff]), float32ToBytes(original)]);

		const decoded = bytesToFloat32(padded.subarray(1));

		expect(Array.from(decoded)).toEqual([0.25, -0.5, 1]);
	});

	it('joins chunks in order', () => {
		const joined = concatFloat32([new Float32Array([1, 2]), new Float32Array([3])]);

		expect(Array.from(joined)).toEqual([1, 2, 3]);
	});
});
