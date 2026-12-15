import { describe, expect, it, vi } from 'vitest';
import { AppConfigStore, type AppConfig } from '../../core/config/app-config.js';
import type { CredentialStore, SettingsStore } from '../../core/ports.js';
import { ensureDefaultBrowserIntegration } from '../composition.js';
import { BrowserCloudDemoLlmClient } from './cloud-demo-client.js';

function sseStream(chunks: string[]): ReadableStream<Uint8Array> {
	const encoder = new TextEncoder();
	return new ReadableStream<Uint8Array>({
		start(controller) {
			for (const chunk of chunks) {
				controller.enqueue(encoder.encode(chunk));
			}
			controller.close();
		},
	});
}

class MemorySettingsStore implements SettingsStore {
	constructor(public value: unknown = null) {}
	async read<T = unknown>(): Promise<T | null> {
		return (this.value ?? null) as T | null;
	}
	async write<T = unknown>(next: T): Promise<void> {
		this.value = next;
	}
}

class EmptyCredentialStore implements CredentialStore {
	async lookup(): Promise<string | undefined> {
		return undefined;
	}
}

describe('BrowserCloudDemoLlmClient', () => {
	it('streams OpenAI-compatible SSE chunks and attaches session header when provided', async () => {
		const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
			new Response(
				sseStream([
					'data: {"choices":[{"delta":{"content":"Hello "}}]}\n\n',
					'data: {"choices":[{"delta":{"content":"world!"}}]}\n\n',
					'data: [DONE]\n\n',
				]),
				{
					status: 200,
					headers: { 'Content-Type': 'text/event-stream' },
				},
			),
		);

		const client = new BrowserCloudDemoLlmClient({
			baseUrl: 'https://demo.example.workers.dev/',
			getSessionToken: async () => 'signed-token-123',
			fetchImpl: fetchMock,
		});

		const deltas: string[] = [];
		const reply = await client.chat({
			backend: 'cloud-demo',
			baseUrl: 'https://should-be-ignored.example.com',
			apiKey: 'should-never-be-sent',
			model: '@cf/meta/llama-3.1-8b-instruct-fast',
			messages: [{ role: 'user', content: 'Hi' }],
			tools: [],
			timeoutMs: 10_000,
			onContentDelta: (text) => deltas.push(text),
		});

		expect(reply.content).toBe('Hello world!');
		expect(deltas).toEqual(['Hello ', 'world!']);
		expect(reply.toolCalls).toEqual([]);
		expect(fetchMock).toHaveBeenCalledTimes(1);
		const [url, init] = fetchMock.mock.calls[0]!;
		expect(url).toBe('https://demo.example.workers.dev/v1/chat/completions');
		expect((init?.headers as Record<string, string>)['X-Demo-Session']).toBe('signed-token-123');
		expect((init?.headers as Record<string, string>).Authorization).toBeUndefined();
	});

	it('parses non-streaming JSON tool call responses', async () => {
		const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
			new Response(
				JSON.stringify({
					choices: [
						{
							message: {
								role: 'assistant',
								content: '',
								tool_calls: [
									{
										id: 'call_1',
										type: 'function',
										function: { name: 'list_articles', arguments: '{"limit":5}' },
									},
								],
							},
						},
					],
				}),
				{
					status: 200,
					headers: { 'Content-Type': 'application/json' },
				},
			),
		);

		const client = new BrowserCloudDemoLlmClient({
			baseUrl: 'https://demo.example.workers.dev',
			fetchImpl: fetchMock,
		});

		const reply = await client.chat({
			backend: 'cloud-demo',
			baseUrl: '',
			apiKey: '',
			model: '@cf/meta/llama-3.1-8b-instruct-fast',
			messages: [{ role: 'user', content: 'List my articles' }],
			tools: [
				{
					name: 'list_articles',
					description: 'List saved articles',
					parameters: { type: 'object', properties: {} },
				},
			],
			timeoutMs: 10_000,
		});

		expect(reply.toolCalls).toEqual([
			{ id: 'call_1', name: 'list_articles', arguments: '{"limit":5}' },
		]);
	});

	it('surfaces a friendly message when the daily 10,000 Neuron quota is reached', async () => {
		const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
			new Response(
				JSON.stringify({
					error: { code: 'daily_quota_exceeded', message: 'Quota hit' },
				}),
				{ status: 429, headers: { 'Content-Type': 'application/json' } },
			),
		);

		const client = new BrowserCloudDemoLlmClient({
			baseUrl: 'https://demo.example.workers.dev',
			fetchImpl: fetchMock,
		});

		await expect(
			client.chat({
				backend: 'cloud-demo',
				baseUrl: '',
				apiKey: '',
				model: '@cf/meta/llama-3.1-8b-instruct-fast',
				messages: [{ role: 'user', content: 'Hello' }],
				tools: [],
				timeoutMs: 10_000,
			}),
		).rejects.toThrow(/10,000 Neurons\/day/i);
	});

	it('lists models from /v1/models', async () => {
		const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
			new Response(
				JSON.stringify({
					data: [
						{ id: '@cf/meta/llama-3.1-8b-instruct-fast' },
						{ id: '@cf/meta/llama-3-8b-instruct' },
					],
				}),
				{ status: 200, headers: { 'Content-Type': 'application/json' } },
			),
		);

		const client = new BrowserCloudDemoLlmClient({
			baseUrl: 'https://demo.example.workers.dev',
			fetchImpl: fetchMock,
		});

		const models = await client.listModels({
			backend: 'cloud-demo',
			baseUrl: '',
			apiKey: '',
			timeoutMs: 10_000,
		});
		expect(models).toEqual([
			'@cf/meta/llama-3.1-8b-instruct-fast',
			'@cf/meta/llama-3-8b-instruct',
		]);
	});
});

describe('ensureDefaultBrowserIntegration with cloud-demo', () => {
	it('auto-provisions both in-browser and cloud-demo on fresh web demo and selects cloud-demo by default', async () => {
		const config = new AppConfigStore(new MemorySettingsStore(null), new EmptyCredentialStore());

		const result = await ensureDefaultBrowserIntegration(config, {
			cloudDemoEnabled: true,
		});

		expect(result.integrations['in-browser']?.backend).toBe('in-browser');
		expect(result.integrations['cloud-demo']).toEqual({
			backend: 'cloud-demo',
			base_url: '',
			api_key_ref: '',
			model: '@cf/meta/llama-3.1-8b-instruct-fast',
		});
		expect(result.selected_integration).toBe('cloud-demo');
	});

	it('preserves explicit in-browser selection when cloudDemoEnabled is true', async () => {
		const saved: AppConfig = {
			integrations: {
				'in-browser': {
					backend: 'in-browser',
					base_url: '',
					api_key_ref: '',
					model: 'HuggingFaceTB/SmolLM2-135M-Instruct',
				},
				'cloud-demo': {
					backend: 'cloud-demo',
					base_url: '',
					api_key_ref: '',
					model: '@cf/meta/llama-3.1-8b-instruct-fast',
				},
			},
			selected_integration: 'in-browser',
		};
		const config = new AppConfigStore(
			new MemorySettingsStore(saved as unknown as Record<string, unknown>),
			new EmptyCredentialStore(),
		);

		const result = await ensureDefaultBrowserIntegration(config, { cloudDemoEnabled: true });
		expect(result.selected_integration).toBe('in-browser');
	});

	it('preserves selected cloud-demo integration when cloudDemoEnabled is true', async () => {
		const saved: AppConfig = {
			integrations: {
				'in-browser': {
					backend: 'in-browser',
					base_url: '',
					api_key_ref: '',
					model: 'HuggingFaceTB/SmolLM2-135M-Instruct',
				},
				'cloud-demo': {
					backend: 'cloud-demo',
					base_url: '',
					api_key_ref: '',
					model: '@cf/meta/llama-3.1-8b-instruct-fast',
				},
			},
			selected_integration: 'cloud-demo',
		};
		const config = new AppConfigStore(
			new MemorySettingsStore(saved as unknown as Record<string, unknown>),
			new EmptyCredentialStore(),
		);

		const result = await ensureDefaultBrowserIntegration(config, { cloudDemoEnabled: true });
		expect(result.selected_integration).toBe('cloud-demo');
	});

	it('falls back to in-browser when cloudDemoEnabled is false', async () => {
		const saved: AppConfig = {
			integrations: {
				'in-browser': {
					backend: 'in-browser',
					base_url: '',
					api_key_ref: '',
					model: 'HuggingFaceTB/SmolLM2-135M-Instruct',
				},
				'cloud-demo': {
					backend: 'cloud-demo',
					base_url: '',
					api_key_ref: '',
					model: '@cf/meta/llama-3.1-8b-instruct-fast',
				},
			},
			selected_integration: 'cloud-demo',
		};
		const config = new AppConfigStore(
			new MemorySettingsStore(saved as unknown as Record<string, unknown>),
			new EmptyCredentialStore(),
		);

		const result = await ensureDefaultBrowserIntegration(config, { cloudDemoEnabled: false });
		expect(result.selected_integration).toBe('in-browser');
	});
});
