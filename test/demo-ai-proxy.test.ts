import { describe, expect, it, vi } from 'vitest';
import worker, {
	clampChatPayload,
	createOpenAiSseTransform,
	isOriginAllowed,
	type DemoAiProxyEnv,
} from '../workers/demo-ai-proxy/src/index.js';

function makeEnv(overrides: Partial<DemoAiProxyEnv> = {}): DemoAiProxyEnv {
	return {
		AI: {
			run: vi.fn().mockResolvedValue({ response: 'Hello from Workers AI' }),
		},
		ALLOWED_ORIGINS: 'https://demo.github.io,http://localhost:5173',
		ALLOWED_MODELS: '@cf/meta/llama-3.1-8b-instruct-fast,@cf/meta/llama-3-8b-instruct',
		DEFAULT_MODEL: '@cf/meta/llama-3.1-8b-instruct-fast',
		MAX_TOKENS: '512',
		MAX_MESSAGES: '10',
		MAX_BODY_BYTES: '8192',
		...overrides,
	};
}

describe('demo-ai-proxy security & clamping helpers', () => {
	it('enforces exact CORS origin allowlist', () => {
		expect(isOriginAllowed('https://demo.github.io', 'https://demo.github.io')).toBe(true);
		expect(isOriginAllowed('https://evil.example.com', 'https://demo.github.io')).toBe(false);
		expect(isOriginAllowed(null, 'https://demo.github.io')).toBe(false);
	});

	it('clamps max_tokens and enforces model allowlist', () => {
		const env = makeEnv();
		const clamped = clampChatPayload(
			{
				model: '@cf/meta/llama-3-8b-instruct',
				messages: [{ role: 'user', content: 'Hi' }],
				max_tokens: 99_999,
			},
			env,
		);
		expect(clamped.model).toBe('@cf/meta/llama-3-8b-instruct');
		expect(clamped.max_tokens).toBe(512);

		expect(() =>
			clampChatPayload(
				{
					model: '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
					messages: [{ role: 'user', content: 'Hi' }],
				},
				env,
			),
		).toThrow(/not enabled/i);
	});

	it('transforms Cloudflare Workers AI SSE chunks to OpenAI format', async () => {
		const encoder = new TextEncoder();
		const source = new ReadableStream<Uint8Array>({
			start(controller) {
				controller.enqueue(encoder.encode('data: {"response":"Hi "}\n\n'));
				controller.enqueue(encoder.encode('data: {"response":"there"}\n\n'));
				controller.enqueue(encoder.encode('data: [DONE]\n\n'));
				controller.close();
			},
		});

		const transformed = source.pipeThrough(
			createOpenAiSseTransform('@cf/meta/llama-3.1-8b-instruct-fast'),
		);
		const text = await new Response(transformed).text();
		expect(text).toContain('"content":"Hi "');
		expect(text).toContain('"content":"there"');
		expect(text).toContain('data: [DONE]');
	});
});

describe('demo-ai-proxy fetch handler', () => {
	it('rejects disallowed origins with 403', async () => {
		const env = makeEnv();
		const res = await worker.fetch(
			new Request('https://proxy.workers.dev/v1/models', {
				headers: { Origin: 'https://attacker.example' },
			}),
			env,
		);
		expect(res.status).toBe(403);
	});

	it('returns allowed models on GET /v1/models', async () => {
		const env = makeEnv();
		const res = await worker.fetch(
			new Request('https://proxy.workers.dev/v1/models', {
				headers: { Origin: 'https://demo.github.io' },
			}),
			env,
		);
		expect(res.status).toBe(200);
		expect(res.headers.get('Access-Control-Allow-Origin')).toBe('https://demo.github.io');
		const body = (await res.json()) as { data: Array<{ id: string }> };
		expect(body.data.map((m) => m.id)).toEqual([
			'@cf/meta/llama-3.1-8b-instruct-fast',
			'@cf/meta/llama-3-8b-instruct',
		]);
	});

	it('maps Workers AI Neuron quota errors to 429 daily_quota_exceeded', async () => {
		const env = makeEnv({
			AI: {
				run: vi.fn().mockRejectedValue(new Error('Daily free allocation of 10000 neurons exceeded')),
			},
		});
		const res = await worker.fetch(
			new Request('https://proxy.workers.dev/v1/chat/completions', {
				method: 'POST',
				headers: {
					Origin: 'https://demo.github.io',
					'Content-Type': 'application/json',
				},
				body: JSON.stringify({
					model: '@cf/meta/llama-3.1-8b-instruct-fast',
					messages: [{ role: 'user', content: 'Hello' }],
					stream: false,
				}),
			}),
			env,
		);
		expect(res.status).toBe(429);
		const body = (await res.json()) as { error: { code: string } };
		expect(body.error.code).toBe('daily_quota_exceeded');
	});
});
