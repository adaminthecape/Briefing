import { describe, expect, it, vi } from 'vitest';
import { integrationSchema } from '../src/core/config/app-config.js';
import { LocalLlmClient, type LocalModelRuntime } from '../src/core/llm/local/client.js';
import {
	TOOL_KEY_PREFIX,
	parseLocalReply,
	partialReplyText,
	toLocalMessages,
} from '../src/core/llm/local/protocol.js';
import { toolValueGate } from '../src/core/llm/local/tool-value-gate.js';
import { RoutingLlmClient } from '../src/core/llm/router.js';
import type { ChatRequest, LlmClient } from '../src/core/llm/openai.js';
import { PipelineError } from '../src/core/utils/errors.js';
import { ModelLoadTracker, type ModelLoadStatus } from '../src/core/llm/local/model-load.js';

const TOOLS = ['move_task', 'pause_task'];

describe('ModelLoadTracker', () => {
	it('delivers the current status on subscribe and later updates until unsubscribed', () => {
		const tracker = new ModelLoadTracker();
		const seen: ModelLoadStatus[] = [];
		const unsubscribe = tracker.subscribe((status) => seen.push(status));

		tracker.update({ state: 'loading', modelId: 'm', file: 'model.onnx', progress: 40 });
		unsubscribe();
		tracker.update({ state: 'ready', modelId: 'm' });

		expect(seen).toEqual([
			{ state: 'idle' },
			{ state: 'loading', modelId: 'm', file: 'model.onnx', progress: 40 },
		]);
	});
});

describe('toolValueGate', () => {
	const gate = toolValueGate(TOOLS);

	it('keeps prefixes of registered names viable and rejects other names', () => {
		expect(gate.isViable('"move')).toBe(true);
		expect(gate.isViable('nu')).toBe(true);
		expect(gate.isViable('"delete')).toBe(false);
		expect(gate.isViable('x')).toBe(false);
	});

	it('reports completion only once a full legal value has been written', () => {
		expect(gate.isComplete('"move')).toBe(false);
		expect(gate.isComplete('"move_task", "args"')).toBe(true);
		expect(gate.isComplete('null, "reply"')).toBe(true);
	});
});

describe('parseLocalReply', () => {
	it('reads a tool call and its arguments', () => {
		const reply = parseLocalReply('"move_task", "args": {"id": 1}}', TOOLS, 'call-1');
		expect(reply.content).toBe('');
		expect(reply.toolCalls).toEqual([{ id: 'call-1', name: 'move_task', arguments: '{"id":1}' }]);
	});

	it('reads a plain reply', () => {
		const reply = parseLocalReply('null, "reply": "Berlin is the capital."}', TOOLS, 'call-1');
		expect(reply).toEqual({ content: 'Berlin is the capital.', toolCalls: [] });
	});

	it('rejects a tool name that is not registered', () => {
		expect(() => parseLocalReply('"delete_task", "args": {}}', TOOLS, 'call-1')).toThrow(
			PipelineError,
		);
	});

	it('returns malformed output as the reply text', () => {
		const reply = parseLocalReply('  just some text', TOOLS, 'call-1');
		expect(reply).toEqual({ content: 'just some text', toolCalls: [] });
	});

	it('extracts reply text when the closing brace is missing', () => {
		const reply = parseLocalReply(
			'null, "reply": "Great answer! How do you feel about working in a team?"',
			TOOLS,
			'call-1',
		);
		expect(reply).toEqual({
			content: 'Great answer! How do you feel about working in a team?',
			toolCalls: [],
		});
	});
});

describe('partialReplyText', () => {
	it('decodes escapes and unicode escapes as they arrive', () => {
		expect(partialReplyText('null, "reply": "Hi \\"there\\"\\n\\u00e9')).toBe('Hi "there"\né');
	});

	it('waits for an incomplete unicode escape', () => {
		expect(partialReplyText('null, "reply": "a\\u00')).toBe('a');
	});

	it('returns nothing for a tool call', () => {
		expect(partialReplyText('"move_task", "args": {}')).toBe('');
	});
});

describe('toLocalMessages', () => {
	it('appends the response contract to the system text and maps tool results to user text', () => {
		const local = toLocalMessages([
			{ role: 'system', content: 'You manage tasks.' },
			{ role: 'user', content: 'Move task 3.' },
			{
				role: 'assistant',
				content: '',
				toolCalls: [{ id: 'c1', name: 'move_task', arguments: '{"id":3}' }],
			},
			{ role: 'tool', toolCallId: 'c1', content: 'Moved.' },
		]);

		expect(local[0]?.role).toBe('system');
		expect(local[0]?.content).toContain('You manage tasks.');
		expect(local[0]?.content).toContain('Reply with ONLY one JSON object');
		expect(local[1]).toEqual({ role: 'user', content: 'Move task 3.' });
		expect(local[2]).toEqual({
			role: 'assistant',
			content: '{"tool":"move_task","args":{"id":3}}',
		});
		expect(local[3]?.role).toBe('user');
		expect(local[3]?.content).toMatch(/^Tool result: Moved\.\n\n/);
		expect(local[3]?.content).toContain('{"tool": null, "reply": "..."}');
	});

	it('omits the JSON contract and reminder in no-tools mode and includes concise tool summaries when tools are given', () => {
		const plain = toLocalMessages(
			[
				{ role: 'system', content: 'You manage tasks.' },
				{ role: 'user', content: 'What is this task about?' },
			],
			[],
		);
		expect(plain).toEqual([
			{ role: 'system', content: 'You manage tasks.' },
			{ role: 'user', content: 'What is this task about?' },
		]);

		const withTools = toLocalMessages(
			[
				{ role: 'system', content: 'You manage tasks.' },
				{ role: 'user', content: 'Tag it.' },
			],
			[
				{
					name: 'add_tags',
					description: 'Adds metadata tags.',
					parameters: {
						type: 'object',
						properties: { tags: { type: 'array' } },
						required: ['tags'],
					},
				},
			],
		);
		expect(withTools[0]?.content).toContain('Available tools:');
		expect(withTools[0]?.content).toContain('- add_tags(tags (required)): Adds metadata tags.');
		expect(withTools[0]?.content).toContain('Reply with ONLY one JSON object');
		expect(withTools[1]?.content).toContain('Reply with a tool only if I ask for a change');
	});
});

describe('LocalLlmClient', () => {
	it('prefills the tool key, streams only the reply text, and parses the final output', async () => {
		const deltas: string[] = [];
		const runtime: LocalModelRuntime = {
			generate: vi.fn(async (request) => {
				expect(request.prefill).toBe(TOOL_KEY_PREFIX);
				request.onText('null, "reply": "Ber');
				request.onText('null, "reply": "Berlin."}');
				return 'null, "reply": "Berlin."}';
			}),
		};
		const client = new LocalLlmClient(runtime);

		const reply = await client.chat({
			baseUrl: 'ignored',
			apiKey: '',
			model: 'onnx-community/Qwen3-0.6B-ONNX',
			messages: [{ role: 'user', content: 'Capital of Germany?' }],
			tools: [{ name: 'move_task', description: '', parameters: {} }],
			timeoutMs: 1000,
			onContentDelta: (text) => deltas.push(text),
		});

		expect(reply.content).toBe('Berlin.');
		expect(deltas.join('')).toBe('Berlin.');
	});

	it('runs plain-text chat without prefill or gate when tools is empty', async () => {
		const deltas: string[] = [];
		const runtime: LocalModelRuntime = {
			generate: vi.fn(async (request) => {
				expect(request.prefill).toBe('');
				expect(request.gate).toBeNull();
				request.onText('This task ');
				request.onText('This task is a test.');
				return 'This task is a test.';
			}),
		};
		const client = new LocalLlmClient(runtime);

		const reply = await client.chat({
			baseUrl: 'ignored',
			apiKey: '',
			model: 'onnx-community/Qwen2.5-1.5B-Instruct',
			messages: [{ role: 'user', content: 'What is this task about?' }],
			tools: [],
			timeoutMs: 1000,
			onContentDelta: (text) => deltas.push(text),
		});

		expect(reply).toEqual({ content: 'This task is a test.', toolCalls: [] });
		expect(deltas.join('')).toBe('This task is a test.');
	});
});

describe('integrationSchema', () => {
	const base = { base_url: '', api_key_ref: '', model: 'HuggingFaceTB/SmolLM2-135M-Instruct' };

	it('allows an in-browser integration without a credential reference', () => {
		expect(integrationSchema.safeParse({ ...base, backend: 'in-browser' }).success).toBe(true);
	});

	it('requires a credential reference for HTTP integrations', () => {
		expect(integrationSchema.safeParse({ ...base, backend: 'http' }).success).toBe(false);
		expect(integrationSchema.safeParse({ ...base }).success).toBe(false);
	});
});

describe('RoutingLlmClient', () => {
	const request = (backend?: ChatRequest['backend']): ChatRequest => ({
		backend,
		baseUrl: '',
		apiKey: '',
		model: 'm',
		messages: [{ role: 'user', content: 'hi' }],
		tools: [],
		timeoutMs: 1000,
	});
	const clientReplying = (content: string): LlmClient => ({
		chat: vi.fn(async () => ({ content, toolCalls: [] })),
		listModels: vi.fn(async () => []),
	});

	it('sends each request to the client for its backend, defaulting to http', async () => {
		const http = clientReplying('http');
		const inBrowser = clientReplying('browser');
		const router = new RoutingLlmClient({ http, 'in-browser': inBrowser });

		expect((await router.chat(request())).content).toBe('http');
		expect((await router.chat(request('in-browser'))).content).toBe('browser');
	});

	it('rejects when the requested backend is not provided by the host', async () => {
		const router = new RoutingLlmClient({ http: clientReplying('http') });
		await expect(router.chat(request('in-browser'))).rejects.toThrow(PipelineError);
	});
});
