import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface RecordedMessage {
	role: string;
	content: string | null;
	tool_call_id?: string;
	tool_calls?: unknown[];
}

export interface RecordedRequest {
	model: string;
	stream: boolean;
	messages: RecordedMessage[];
	tools?: unknown[];
	tool_choice?: unknown;
	reasoning_effort?: string;
}

export interface ScriptedReply {
	content?: string;
	tool_calls?: unknown[];
	/** Returned as `message.reasoning`, as Ollama does for thinking models. */
	reasoning?: string;
	/** Returned as `usage.completion_tokens_details.reasoning_tokens` when set. */
	reasoning_tokens?: number;
}

/** `'hang'` keeps the request open without replying, to exercise timeouts. */
export type Script = (ScriptedReply | 'hang')[];

export interface FakeOllama {
	host: string;
	requests: RecordedRequest[];
	close(): Promise<void>;
}

function readBody(request: IncomingMessage): Promise<string> {
	return new Promise((resolve, reject) => {
		let body = '';
		request.setEncoding('utf8');
		request.on('data', (chunk: string) => (body += chunk));
		request.on('end', () => resolve(body));
		request.on('error', reject);
	});
}

/** Splits text in two so a streamed reply arrives in more than one fragment. */
function halves(text: string): string[] {
	const middle = Math.ceil(text.length / 2);
	return text === '' ? [] : [text.slice(0, middle), text.slice(middle)].filter((part) => part !== '');
}

/** Builds the SSE chunks a streaming provider would send for one scripted reply. */
function toStreamChunks(next: ScriptedReply): unknown[] {
	const base = { id: 'chatcmpl-test', object: 'chat.completion.chunk', created: 0, model: 'fake' };
	const chunks: unknown[] = [];
	for (const part of halves(next.content ?? '')) {
		chunks.push({ ...base, choices: [{ index: 0, delta: { content: part }, finish_reason: null }] });
	}
	if (next.reasoning !== undefined) {
		chunks.push({ ...base, choices: [{ index: 0, delta: { reasoning: next.reasoning }, finish_reason: null }] });
	}
	(next.tool_calls ?? []).forEach((call, index) => {
		const { id, function: fn } = call as { id: string; function: { name: string; arguments: string } };
		chunks.push({
			...base,
			choices: [{ index: 0, delta: { tool_calls: [{ index, id, type: 'function', function: { name: fn.name, arguments: '' } }] }, finish_reason: null }],
		});
		for (const part of halves(fn.arguments)) {
			chunks.push({
				...base,
				choices: [{ index: 0, delta: { tool_calls: [{ index, function: { arguments: part } }] }, finish_reason: null }],
			});
		}
	});
	chunks.push({
		...base,
		choices: [{ index: 0, delta: {}, finish_reason: next.tool_calls ? 'tool_calls' : 'stop' }],
	});
	if (next.reasoning_tokens !== undefined) {
		chunks.push({
			...base,
			choices: [],
			usage: {
				prompt_tokens: 1,
				completion_tokens: 1,
				total_tokens: 2,
				completion_tokens_details: { reasoning_tokens: next.reasoning_tokens },
			},
		});
	}
	return chunks;
}

/**
 * Starts a local HTTP server that answers `POST /v1/chat/completions` (the OpenAI-compatible
 * endpoint) from a script, one reply per request. Streaming requests get SSE chunks.
 */
export async function startFakeOllama(script: Script): Promise<FakeOllama> {
	const requests: RecordedRequest[] = [];
	const replies = [...script];
	const server: Server = createServer(async (request, response) => {
		if (request.method !== 'POST' || request.url !== '/v1/chat/completions') {
			response.writeHead(404, { 'Content-Type': 'text/plain' });
			response.end('not found');
			return;
		}
		const recorded = JSON.parse(await readBody(request)) as RecordedRequest;
		requests.push(recorded);
		const next = replies.shift();
		if (next === 'hang') {
			return;
		}
		if (next === undefined) {
			response.writeHead(500, { 'Content-Type': 'text/plain' });
			response.end('no scripted reply left');
			return;
		}
		if (recorded.stream) {
			response.writeHead(200, { 'Content-Type': 'text/event-stream' });
			response.end(
				toStreamChunks(next)
					.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`)
					.join('') + 'data: [DONE]\n\n',
			);
			return;
		}
		const toolCalls = next.tool_calls;
		response.writeHead(200, { 'Content-Type': 'application/json' });
		response.end(
			JSON.stringify({
				id: 'chatcmpl-test',
				object: 'chat.completion',
				created: 0,
				model: 'fake',
				choices: [
					{
						index: 0,
						message: {
							role: 'assistant',
							content: next.content ?? null,
							...(toolCalls ? { tool_calls: toolCalls } : {}),
							...(next.reasoning === undefined ? {} : { reasoning: next.reasoning }),
						},
						finish_reason: toolCalls ? 'tool_calls' : 'stop',
					},
				],
				...(next.reasoning_tokens === undefined
					? {}
					: {
							usage: {
								prompt_tokens: 1,
								completion_tokens: 1,
								total_tokens: 2,
								completion_tokens_details: { reasoning_tokens: next.reasoning_tokens },
							},
						}),
			}),
		);
	});

	await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
	const { port } = server.address() as AddressInfo;
	return {
		host: `http://127.0.0.1:${port}`,
		requests,
		close: () =>
			new Promise<void>((resolve, reject) => {
				server.closeAllConnections();
				server.close((err) => (err ? reject(err) : resolve()));
			}),
	};
}
