import { afterEach, describe, expect, it, vi } from 'vitest';

function stubNavigator(props: Record<string, unknown>): void {
	vi.stubGlobal('navigator', props);
}

describe('platform TTS capability detection', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.resetModules();
	});

	it('treats mobile Android Chrome with navigator.gpu as constrained and forces WASM', async () => {
		stubNavigator({
			userAgent:
				'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36',
			hardwareConcurrency: 8,
			deviceMemory: 8,
			gpu: { requestAdapter: vi.fn().mockResolvedValue({ name: 'Adreno' }) },
		});

		const platform = await import('../frontend/src/services/platform.js');
		expect(platform.isMobileDevice()).toBe(true);
		expect(platform.isConstrainedDevice()).toBe(true);
		expect(platform.shouldDefaultToKokoro()).toBe(false);
		await expect(platform.resolvePreferredTtsDevice()).resolves.toBe('wasm');
	});

	it('defaults to Web Speech on desktop Firefox without WebGPU', async () => {
		stubNavigator({
			userAgent:
				'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:132.0) Gecko/20100101 Firefox/132.0',
			hardwareConcurrency: 12,
			deviceMemory: 16,
		});

		const platform = await import('../frontend/src/services/platform.js');
		expect(platform.isMobileDevice()).toBe(false);
		expect(platform.hasWebGpuSupport()).toBe(false);
		expect(platform.shouldDefaultToKokoro()).toBe(false);
		await expect(platform.resolvePreferredTtsDevice()).resolves.toBe('wasm');
	});

	it('allows Kokoro WebGPU default on desktop with a real GPU adapter', async () => {
		const requestAdapter = vi.fn().mockResolvedValue({ name: 'Desktop GPU' });
		stubNavigator({
			userAgent:
				'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
			hardwareConcurrency: 16,
			deviceMemory: 16,
			gpu: { requestAdapter },
		});

		const platform = await import('../frontend/src/services/platform.js');
		expect(platform.isMobileDevice()).toBe(false);
		expect(platform.isConstrainedDevice()).toBe(false);
		expect(platform.shouldDefaultToKokoro()).toBe(true);
		await expect(platform.resolvePreferredTtsDevice()).resolves.toBe('webgpu');
		expect(requestAdapter).toHaveBeenCalledTimes(1);
	});

	it('falls back to WASM on desktop when navigator.gpu.requestAdapter returns null', async () => {
		stubNavigator({
			userAgent:
				'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
			hardwareConcurrency: 8,
			deviceMemory: 8,
			gpu: { requestAdapter: vi.fn().mockResolvedValue(null) },
		});

		const platform = await import('../frontend/src/services/platform.js');
		await expect(platform.resolvePreferredTtsDevice()).resolves.toBe('wasm');
	});
});

describe('browserTts timeout and worker termination', () => {
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
		vi.resetModules();
	});

	it('terminates a stalled worker and throws BrowserTtsTimeoutError on synthesis timeout', async () => {
		vi.useFakeTimers();
		const terminate = vi.fn();
		const listeners = new Map<string, Array<(event: unknown) => void>>();

		class MockWorker {
			postMessage(msg: { id: number; type: string }): void {
				if (msg.type === 'synthesize') {
					// Simulate model loaded -> synthesis started, then hang forever
					queueMicrotask(() => {
						const msgListeners = listeners.get('message') ?? [];
						for (const fn of msgListeners) {
							fn({
								data: {
									id: msg.id,
									type: 'progress',
									progress: { status: 'synthesizing' },
								},
							});
						}
					});
				}
			}
			addEventListener(type: string, fn: (event: unknown) => void): void {
				const list = listeners.get(type) ?? [];
				list.push(fn);
				listeners.set(type, list);
			}
			terminate = terminate;
		}

		vi.stubGlobal('Worker', MockWorker);

		const browserTts = await import('../frontend/src/services/browserTts.js');
		const promise = browserTts.synthesizeBrowserSpeech(
			browserTts.KOKORO_MODEL_ID,
			'wasm',
			'Hello world.',
			undefined,
			{
				engine: 'kokoro',
				synthesisTimeoutMs: 500,
				loadStallTimeoutMs: 5000,
			},
		);

		const expectation = expect(promise).rejects.toBeInstanceOf(
			browserTts.BrowserTtsTimeoutError,
		);
		await vi.advanceTimersByTimeAsync(600);
		await expectation;
		expect(terminate).toHaveBeenCalledTimes(1);
	});
});

describe('splitTextIntoSpeechChunks', () => {
	it('splits long multi-sentence paragraphs into bounded chunks', async () => {
		const { splitTextIntoSpeechChunks } = await import(
			'../frontend/src/services/briefingPlayer.js'
		);
		const text =
			'First sentence is reasonably short. Second sentence adds more context to the article summary. Third sentence pushes the paragraph well past the target chunk size so that neural TTS synthesizes faster on slower laptops.';

		const chunks = splitTextIntoSpeechChunks(text, 100);
		expect(chunks.length).toBeGreaterThan(1);
		for (const chunk of chunks) {
			expect(chunk.length).toBeLessThanOrEqual(100);
		}
		expect(chunks.join(' ')).toBe(text);
	});
});
