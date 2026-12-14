import { describe, expect, it } from 'vitest';
import type { ChatCompletionChunk } from 'openai/resources/chat/completions';
import { chat, readChatStream, type LlmClient } from '../src/core/llm/openai.js';
import { extractInlineToolCalls } from '../src/core/llm/inline-tool-calls.js';
import { RoutingLlmClient } from '../src/core/llm/router.js';
import { AppConfigStore } from '../src/core/config/app-config.js';
import { AppService } from '../src/core/service/app-service.js';
import { IndexedDbFileSystem } from '../src/browser/fs/file-system.js';
import { IndexedDbFolderInspector } from '../src/browser/fs/folders.js';
import { AppError } from '../src/core/utils/errors.js';
import { credentials, memorySettings } from './helpers.js';
import { startFakeOllama } from './fake-ollama.js';

const base = { id: 'chatcmpl-test', object: 'chat.completion.chunk', created: 0, model: 'fake' };

function delta(fields: Record<string, unknown>): unknown {
	return { ...base, choices: [{ index: 0, delta: fields, finish_reason: null }] };
}

function streamOf(chunks: unknown[]): AsyncIterable<ChatCompletionChunk> {
	return (async function* () {
		for (const chunk of chunks) {
			yield chunk as ChatCompletionChunk;
		}
	})();
}

describe('readChatStream', () => {
	it('joins content fragments and reports each one as it arrives', async () => {
		const seen: string[] = [];
		const reply = await readChatStream(
			streamOf([delta({ content: 'Hel' }), delta({ content: 'lo' })]),
			(text) => seen.push(text),
		);

		expect(reply.content).toBe('Hello');
		expect(seen).toEqual(['Hel', 'lo']);
	});

	it('merges tool-call fragments by index, in index order', async () => {
		const reply = await readChatStream(
			streamOf([
				delta({ tool_calls: [{ index: 1, id: 'call_b', type: 'function', function: { name: 'move_task', arguments: '' } }] }),
				delta({ tool_calls: [{ index: 0, id: 'call_a', type: 'function', function: { name: 'search_tasks', arguments: '{"query":' } }] }),
				delta({ tool_calls: [{ index: 0, function: { arguments: '"x"}' } }] }),
				delta({ tool_calls: [{ index: 1, function: { arguments: '{}' } }] }),
			]),
		);

		expect(reply.toolCalls).toEqual([
			{ id: 'call_a', name: 'search_tasks', arguments: '{"query":"x"}' },
			{ id: 'call_b', name: 'move_task', arguments: '{}' },
		]);
	});

	it('keeps a tool call with no argument text as empty arguments', async () => {
		const reply = await readChatStream(
			streamOf([delta({ tool_calls: [{ index: 0, id: 'call_a', type: 'function', function: { name: 'list_tasks', arguments: '' } }] })]),
		);

		expect(reply.toolCalls).toEqual([{ id: 'call_a', name: 'list_tasks', arguments: '' }]);
	});

	it('reads reasoning deltas and the reasoning token count from the usage chunk', async () => {
		const reply = await readChatStream(
			streamOf([
				delta({ reasoning: 'Think ' }),
				delta({ reasoning: 'hard' }),
				delta({ content: 'ok' }),
				{ ...base, choices: [], usage: { prompt_tokens: 1, completion_tokens: 9, total_tokens: 10, completion_tokens_details: { reasoning_tokens: 7 } } },
			]),
		);

		expect(reply.reasoning).toBe('Think hard');
		expect(reply.reasoningTokens).toBe(7);
	});

	it('reports no reasoning when the provider sends none', async () => {
		const reply = await readChatStream(streamOf([delta({ content: 'ok' })]));

		expect(reply.reasoning).toBeNull();
		expect(reply.reasoningTokens).toBeNull();
	});

	it('rejects a stream that never carries a choice', async () => {
		await expect(readChatStream(streamOf([]))).rejects.toBeInstanceOf(AppError);
	});
});

describe('chat over a streaming endpoint', () => {
	it('sends stream: true, reports text as it arrives, and resolves with the full reply', async () => {
		const server = await startFakeOllama([
			{
				content: 'Lisbon is the capital.',
				tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'search_tasks', arguments: '{"query":"invoices"}' } }],
			},
		]);
		try {
			const seen: string[] = [];
			const reply = await chat({
				baseUrl: `${server.host}/v1`,
				apiKey: 'test-key',
				model: 'fake',
				messages: [{ role: 'user', content: 'hi' }],
				tools: [{ name: 'search_tasks', description: 'Search tasks', parameters: { type: 'object' } }],
				timeoutMs: 5000,
				onContentDelta: (text) => seen.push(text),
			});

			expect(server.requests[0].stream).toBe(true);
			expect(server.requests[0].tool_choice).toBe('auto');
			expect(seen.length).toBeGreaterThan(1);
			expect(seen.join('')).toBe('Lisbon is the capital.');
			expect(reply.content).toBe('Lisbon is the capital.');
			expect(reply.toolCalls).toEqual([{ id: 'call_1', name: 'search_tasks', arguments: '{"query":"invoices"}' }]);
		} finally {
			await server.close();
		}
	});
});

describe('AgentConversationUtils.runConversation streaming', () => {
	it('passes onContentDelta from the runtime to every model call', async () => {
		const calls: boolean[] = [];
		const llm: LlmClient = {
			listModels: async () => [],
			chat: async (request) => {
				calls.push(request.onContentDelta !== undefined);
				request.onContentDelta?.('Hi');
				return { content: 'Hi', toolCalls: [] };
			},
		};
		const seen: string[] = [];
		const settings = memorySettings(
			JSON.stringify({
				selected_integration: 'mock',
				integrations: {
					mock: { base_url: 'https://mock.local/v1', api_key_ref: 'K', model: 'mock-model' },
				},
			}),
		);
		const service = new AppService({
			config: new AppConfigStore(settings, credentials({ K: 'test-key' })),
			credentials: credentials({ K: 'test-key' }),
			llm,
			fs: new IndexedDbFileSystem('test'),
			folderInspector: new IndexedDbFolderInspector(),
		});

		const result = await service.chat(
			[{ role: 'user', content: 'hello' }],
			{ onContentDelta: (text) => seen.push(text) },
		);

		expect(calls).toEqual([true]);
		expect(seen).toEqual(['Hi']);
		expect(result.reply).toBe('Hi');
	});
});

describe('inline LFM tool call parsing', () => {
	it('extracts LFM2.5 tool calls and recovers from an unclosed call before the next call', () => {
		const raw = [
			'Thanks for that thorough answer on state management. Before we wrap up, is there anything you\'d like to share about your experience or any questions for me about this role?',
			'',
			'<|tool_call_start|>[complete_interview(rubricScores={"architecture": 4, "performance": 2, "api_design": 3, "communication": 4}, feedback={"architecture": {"score": 4, "notes": "Clear separation of concerns between local, shared, and URL state. Could expand on specific patterns (e.g., Zustand/Redux for client store, query params for shareable UI state)."}, "performance": {"score": 2, "notes": "No dedicated question was asked about performance profiling or list rendering bottlenecks in this session; would benefit from a follow-up on memoization, virtualization, and network latency."}, "api_design": {"score": 3, "notes": "Acknowledged server sync as important. Could go deeper into validation, error contracts, and client-server boundary handling (e.g., retries, idempotency)."}}, complete_interview(rubricScores={"architecture": 4, "performance": 2, "api_design": 3, "communication": 4})]<|tool_call_end|>',
		].join('\n');

		const parsed = extractInlineToolCalls(raw);

		expect(parsed.content).toBe(
			"Thanks for that thorough answer on state management. Before we wrap up, is there anything you'd like to share about your experience or any questions for me about this role?",
		);
		expect(parsed.toolCalls).toHaveLength(2);
		expect(parsed.toolCalls[0].name).toBe('complete_interview');
		expect(JSON.parse(parsed.toolCalls[0].arguments)).toEqual({
			rubricScores: { architecture: 4, performance: 2, api_design: 3, communication: 4 },
			feedback: {
				architecture: {
					score: 4,
					notes: 'Clear separation of concerns between local, shared, and URL state. Could expand on specific patterns (e.g., Zustand/Redux for client store, query params for shareable UI state).',
				},
				performance: {
					score: 2,
					notes: 'No dedicated question was asked about performance profiling or list rendering bottlenecks in this session; would benefit from a follow-up on memoization, virtualization, and network latency.',
				},
				api_design: {
					score: 3,
					notes: 'Acknowledged server sync as important. Could go deeper into validation, error contracts, and client-server boundary handling (e.g., retries, idempotency).',
				},
			},
		});
		expect(parsed.toolCalls[1].name).toBe('complete_interview');
		expect(JSON.parse(parsed.toolCalls[1].arguments)).toEqual({
			rubricScores: { architecture: 4, performance: 2, api_design: 3, communication: 4 },
		});
	});

	it('suppresses <|tool_call_start|>...<|tool_call_end|> from streamed content deltas in readChatStream', async () => {
		const seen: string[] = [];
		const reply = await readChatStream(
			streamOf([
				delta({ content: 'Great answer. <|tool_cal' }),
				delta({ content: 'l_start|>[advance_question(questionIndex=2, ' }),
				delta({ content: "reason='solid')]" }),
				delta({ content: '<|tool_call_end|>' }),
			]),
			(text) => seen.push(text),
		);

		expect(seen.join('')).toBe('Great answer. ');
		expect(reply.content).toBe('Great answer.');
		expect(reply.toolCalls).toEqual([
			{
				id: 'inline_call_1',
				name: 'advance_question',
				arguments: JSON.stringify({ questionIndex: 2, reason: 'solid' }),
			},
		]);
	});

	it('supports Python-style dicts/booleans and JSON payloads inside <|tool_call_start|>', () => {
		const py = extractInlineToolCalls(
			"<|tool_call_start|>[search_tasks(query='test', includeDone=False, filters={'tag': 'ui', 'empty': None})]<|tool_call_end|>",
		);
		expect(py.content).toBe('');
		expect(py.toolCalls).toHaveLength(1);
		expect(JSON.parse(py.toolCalls[0].arguments)).toEqual({
			query: 'test',
			includeDone: false,
			filters: { tag: 'ui', empty: null },
		});

		const json = extractInlineToolCalls(
			'<|tool_call_start|>{"name": "list_tasks", "arguments": {"limit": 5}}<|tool_call_end|>',
		);
		expect(json.content).toBe('');
		expect(json.toolCalls).toEqual([
			{ id: 'inline_call_1', name: 'list_tasks', arguments: '{"limit":5}' },
		]);
	});

	it('normalizes inline tool calls in RoutingLlmClient for non-OpenAI backends', async () => {
		const seen: string[] = [];
		const router = new RoutingLlmClient({
			http: {
				listModels: async () => [],
				chat: async (req) => {
					req.onContentDelta?.('Done.\n<|tool_call_start|>[ping(ok=True)]<|tool_call_end|>');
					return {
						content: 'Done.\n<|tool_call_start|>[ping(ok=True)]<|tool_call_end|>',
						toolCalls: [],
					};
				},
			},
		});

		const reply = await router.chat({
			baseUrl: 'http://localhost:11434/v1',
			apiKey: 'k',
			model: 'lfm2.5',
			messages: [{ role: 'user', content: 'hi' }],
			tools: [],
			timeoutMs: 5000,
			onContentDelta: (t) => seen.push(t),
		});

		expect(seen.join('')).toBe('Done.\n');
		expect(reply.content).toBe('Done.');
		expect(reply.toolCalls).toEqual([
			{ id: 'inline_call_1', name: 'ping', arguments: '{"ok":true}' },
		]);
	});
});
