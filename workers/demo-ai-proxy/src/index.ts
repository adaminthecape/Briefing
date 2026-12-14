/**
 * Zero-logging, keyless Cloudflare Worker proxy for the web-demo Cloud Demo AI fallback.
 *
 * Security & cost guardrails:
 * - Uses the native `env.AI` Workers AI binding (no Cloudflare API tokens anywhere).
 * - Strict CORS origin allowlist (`ALLOWED_ORIGINS`).
 * - Strict model allowlist (`ALLOWED_MODELS`).
 * - Bounded request body reading (`MAX_BODY_BYTES`), message count (`MAX_MESSAGES`),
 *   and output token clamping (`MAX_TOKENS`).
 * - Per-IP rate limiting (native `RATE_LIMITER` binding when attached, with hashed-IP fallback).
 * - Optional Cloudflare Turnstile + HMAC-SHA256 session tokens (`TURNSTILE_SECRET_KEY` +
 *   `SESSION_SIGNING_SECRET`) using Web Crypto `crypto.subtle`.
 * - Never logs prompts, messages, tool arguments, or raw client IPs.
 */

export interface AiBinding {
	run(model: string, inputs: Record<string, unknown>): Promise<unknown>;
}

export interface RateLimiterBinding {
	limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface DemoAiProxyEnv {
	AI: AiBinding;
	RATE_LIMITER?: RateLimiterBinding;
	ALLOWED_ORIGINS?: string;
	ALLOWED_MODELS?: string;
	DEFAULT_MODEL?: string;
	MAX_TOKENS?: string;
	MAX_MESSAGES?: string;
	MAX_BODY_BYTES?: string;
	RATE_LIMIT_MAX_REQUESTS?: string;
	RATE_LIMIT_WINDOW_SECONDS?: string;
	TURNSTILE_SECRET_KEY?: string;
	SESSION_SIGNING_SECRET?: string;
}

export interface OpenAiChatMessage {
	role: 'system' | 'user' | 'assistant' | 'tool';
	content: string | null;
	tool_calls?: Array<{
		id: string;
		type: 'function';
		function: { name: string; arguments: string };
	}>;
	tool_call_id?: string;
}

export interface OpenAiToolDefinition {
	type: 'function';
	function: {
		name: string;
		description?: string;
		parameters?: Record<string, unknown>;
	};
}

export interface ClampedChatPayload {
	model: string;
	messages: OpenAiChatMessage[];
	tools: OpenAiToolDefinition[];
	max_tokens: number;
	stream: boolean;
}

const DEFAULT_MODEL_FALLBACK = '@cf/meta/llama-3.1-8b-instruct-fast';
const DEFAULT_MAX_TOKENS = 768;
const DEFAULT_MAX_MESSAGES = 20;
const DEFAULT_MAX_BODY_BYTES = 24_576;
const DEFAULT_RATE_LIMIT_MAX = 20;
const DEFAULT_RATE_LIMIT_WINDOW_SECONDS = 3600;
const SESSION_TTL_SECONDS = 1800;

function parseList(raw: string | undefined): string[] {
	if (!raw) {
		return [];
	}
	return raw
		.split(',')
		.map((item) => item.trim())
		.filter(Boolean);
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
	if (!raw) {
		return fallback;
	}
	const parsed = Number.parseInt(raw, 10);
	return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function isOriginAllowed(origin: string | null, allowedOriginsRaw: string | undefined): boolean {
	const allowed = parseList(allowedOriginsRaw);
	if (allowed.length === 0) {
		return false;
	}
	if (!origin) {
		return false;
	}
	return allowed.includes(origin);
}

function corsHeaders(origin: string | null, allowed: boolean): Record<string, string> {
	const headers: Record<string, string> = {
		Vary: 'Origin',
		'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
		'Access-Control-Allow-Headers': 'Content-Type, X-Demo-Session',
		'Access-Control-Max-Age': '86400',
	};
	if (allowed && origin) {
		headers['Access-Control-Allow-Origin'] = origin;
	}
	return headers;
}

function jsonResponse(
	body: unknown,
	status: number,
	extraHeaders: Record<string, string> = {},
): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: {
			'Content-Type': 'application/json; charset=utf-8',
			'Cache-Control': 'no-store',
			...extraHeaders,
		},
	});
}

function errorResponse(
	status: number,
	code: string,
	message: string,
	extraHeaders: Record<string, string> = {},
): Response {
	return jsonResponse({ error: { code, message } }, status, extraHeaders);
}

async function readBoundedJson(request: Request, maxBytes: number): Promise<unknown> {
	const contentLength = request.headers.get('content-length');
	if (contentLength) {
		const declared = Number.parseInt(contentLength, 10);
		if (Number.isFinite(declared) && declared > maxBytes) {
			throw new PayloadTooLargeError(maxBytes);
		}
	}

	const reader = request.body?.getReader();
	if (!reader) {
		throw new BadRequestError('Request body is empty.');
	}

	const chunks: Uint8Array[] = [];
	let total = 0;
	try {
		while (true) {
			const { done, value } = await reader.read();
			if (done) {
				break;
			}
			total += value.byteLength;
			if (total > maxBytes) {
				await reader.cancel();
				throw new PayloadTooLargeError(maxBytes);
			}
			chunks.push(value);
		}
	} finally {
		reader.releaseLock();
	}

	const merged = new Uint8Array(total);
	let offset = 0;
	for (const chunk of chunks) {
		merged.set(chunk, offset);
		offset += chunk.byteLength;
	}

	try {
		return JSON.parse(new TextDecoder().decode(merged));
	} catch {
		throw new BadRequestError('Request body must be valid JSON.');
	}
}

class BadRequestError extends Error {
	readonly status = 400;
	readonly code = 'invalid_request';
}

class PayloadTooLargeError extends Error {
	readonly status = 413;
	readonly code = 'payload_too_large';
	constructor(maxBytes: number) {
		super(`Request body exceeds the ${maxBytes}-byte demo limit.`);
	}
}

const VALID_ROLES = new Set(['system', 'user', 'assistant', 'tool']);

export function clampChatPayload(
	raw: unknown,
	env: Pick<DemoAiProxyEnv, 'ALLOWED_MODELS' | 'DEFAULT_MODEL' | 'MAX_TOKENS' | 'MAX_MESSAGES'>,
): ClampedChatPayload {
	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
		throw new BadRequestError('Request body must be a JSON object.');
	}
	const body = raw as Record<string, unknown>;

	const allowedModels = parseList(env.ALLOWED_MODELS);
	const defaultModel = (env.DEFAULT_MODEL?.trim() || allowedModels[0] || DEFAULT_MODEL_FALLBACK);
	const modelList = allowedModels.length > 0 ? allowedModels : [defaultModel];
	const requestedModel = typeof body.model === 'string' && body.model.trim() ? body.model.trim() : defaultModel;
	if (!modelList.includes(requestedModel)) {
		throw new BadRequestError(`Model "${requestedModel}" is not enabled on this demo proxy.`);
	}

	if (!Array.isArray(body.messages) || body.messages.length === 0) {
		throw new BadRequestError('`messages` must be a non-empty array.');
	}
	const maxMessages = parsePositiveInt(env.MAX_MESSAGES, DEFAULT_MAX_MESSAGES);
	if (body.messages.length > maxMessages) {
		throw new BadRequestError(`Too many messages (max ${maxMessages} for the demo).`);
	}

	const messages: OpenAiChatMessage[] = [];
	for (const item of body.messages) {
		if (!item || typeof item !== 'object') {
			throw new BadRequestError('Each message must be an object.');
		}
		const msg = item as Record<string, unknown>;
		const role = typeof msg.role === 'string' ? msg.role : '';
		if (!VALID_ROLES.has(role)) {
			throw new BadRequestError(`Unsupported message role "${role}".`);
		}
		const content =
			typeof msg.content === 'string' ? msg.content : msg.content === null ? null : '';
		const next: OpenAiChatMessage = {
			role: role as OpenAiChatMessage['role'],
			content,
		};
		if (role === 'tool' && typeof msg.tool_call_id === 'string') {
			next.tool_call_id = msg.tool_call_id;
		}
		if (role === 'assistant' && Array.isArray(msg.tool_calls)) {
			next.tool_calls = msg.tool_calls
				.filter((tc): tc is Record<string, unknown> => Boolean(tc && typeof tc === 'object'))
				.map((tc, index) => {
					const fn = (tc.function ?? {}) as Record<string, unknown>;
					return {
						id: typeof tc.id === 'string' ? tc.id : `call_${index}`,
						type: 'function' as const,
						function: {
							name: typeof fn.name === 'string' ? fn.name : '',
							arguments: typeof fn.arguments === 'string' ? fn.arguments : '{}',
						},
					};
				})
				.filter((tc) => tc.function.name.length > 0);
		}
		messages.push(next);
	}

	const tools: OpenAiToolDefinition[] = [];
	if (Array.isArray(body.tools)) {
		for (const item of body.tools.slice(0, 16)) {
			if (!item || typeof item !== 'object') {
				continue;
			}
			const tool = item as Record<string, unknown>;
			const fn = tool.function as Record<string, unknown> | undefined;
			if (tool.type === 'function' && fn && typeof fn.name === 'string' && fn.name.trim()) {
				tools.push({
					type: 'function',
					function: {
						name: fn.name.trim(),
						description: typeof fn.description === 'string' ? fn.description : undefined,
						parameters:
							fn.parameters && typeof fn.parameters === 'object'
								? (fn.parameters as Record<string, unknown>)
								: undefined,
					},
				});
			}
		}
	}

	const maxTokensCap = parsePositiveInt(env.MAX_TOKENS, DEFAULT_MAX_TOKENS);
	const requestedMaxTokens =
		typeof body.max_tokens === 'number' && Number.isFinite(body.max_tokens) && body.max_tokens > 0
			? Math.floor(body.max_tokens)
			: maxTokensCap;

	return {
		model: requestedModel,
		messages,
		tools,
		max_tokens: Math.min(requestedMaxTokens, maxTokensCap),
		stream: body.stream !== false,
	};
}

function toBase64Url(bytes: Uint8Array): string {
	let binary = '';
	for (const byte of bytes) {
		binary += String.fromCharCode(byte);
	}
	return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(encoded: string): Uint8Array<ArrayBuffer> {
	const padded = encoded.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (encoded.length % 4)) % 4);
	const binary = atob(padded);
	const out = new Uint8Array(new ArrayBuffer(binary.length));
	for (let i = 0; i < binary.length; i++) {
		out[i] = binary.charCodeAt(i);
	}
	return out;
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
	return crypto.subtle.importKey(
		'raw',
		new TextEncoder().encode(secret),
		{ name: 'HMAC', hash: 'SHA-256' },
		false,
		['sign', 'verify'],
	);
}

async function signSessionToken(secret: string, ttlSeconds: number): Promise<string> {
	const payload = JSON.stringify({
		exp: Math.floor(Date.now() / 1000) + ttlSeconds,
		jti: crypto.randomUUID(),
	});
	const payloadBytes = new TextEncoder().encode(payload);
	const payloadB64 = toBase64Url(payloadBytes);
	const key = await importHmacKey(secret);
	const signature = new Uint8Array(
		await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payloadB64)),
	);
	return `${payloadB64}.${toBase64Url(signature)}`;
}

async function verifySessionToken(token: string, secret: string): Promise<boolean> {
	const dot = token.indexOf('.');
	if (dot <= 0 || dot === token.length - 1) {
		return false;
	}
	const payloadB64 = token.slice(0, dot);
	const sigB64 = token.slice(dot + 1);
	try {
		const key = await importHmacKey(secret);
		const validSig = await crypto.subtle.verify(
			'HMAC',
			key,
			fromBase64Url(sigB64),
			new TextEncoder().encode(payloadB64),
		);
		if (!validSig) {
			return false;
		}
		const payload = JSON.parse(new TextDecoder().decode(fromBase64Url(payloadB64))) as {
			exp?: number;
		};
		return typeof payload.exp === 'number' && payload.exp > Math.floor(Date.now() / 1000);
	} catch {
		return false;
	}
}

async function hashClientIp(ip: string): Promise<string> {
	const digest = new Uint8Array(
		await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ip)),
	);
	return toBase64Url(digest).slice(0, 24);
}

function isQuotaError(err: unknown): boolean {
	const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
	return (
		msg.includes('neuron') ||
		msg.includes('quota') ||
		msg.includes('daily limit') ||
		msg.includes('exceeded') ||
		msg.includes('3040')
	);
}

/**
 * Transforms Cloudflare Workers AI SSE (`data: {"response":"..."}`) into OpenAI-compatible
 * `chat.completion.chunk` SSE events without buffering the full response in memory.
 */
export function createOpenAiSseTransform(model: string): TransformStream<Uint8Array, Uint8Array> {
	const decoder = new TextDecoder();
	const encoder = new TextEncoder();
	const completionId = `chatcmpl-${crypto.randomUUID()}`;
	let buffer = '';

	const emitLine = (controller: TransformStreamDefaultController<Uint8Array>, rawLine: string) => {
		const line = rawLine.trim();
		if (!line || !line.startsWith('data:')) {
			return;
		}
		const payload = line.slice('data:'.length).trim();
		if (payload === '[DONE]') {
			controller.enqueue(encoder.encode('data: [DONE]\n\n'));
			return;
		}
		try {
			const parsed = JSON.parse(payload) as {
				response?: string;
				choices?: unknown[];
				tool_calls?: Array<{ name?: string; arguments?: unknown }>;
			};
			// Pass through if already in OpenAI chunk format.
			if (Array.isArray(parsed.choices)) {
				controller.enqueue(encoder.encode(`data: ${payload}\n\n`));
				return;
			}
			const delta: Record<string, unknown> = {};
			if (typeof parsed.response === 'string' && parsed.response.length > 0) {
				delta.content = parsed.response;
			}
			if (Array.isArray(parsed.tool_calls) && parsed.tool_calls.length > 0) {
				delta.tool_calls = parsed.tool_calls
					.filter((tc) => typeof tc.name === 'string' && tc.name.length > 0)
					.map((tc, index) => ({
						index,
						id: `call_${index}_${crypto.randomUUID().slice(0, 8)}`,
						type: 'function',
						function: {
							name: tc.name,
							arguments:
								typeof tc.arguments === 'string'
									? tc.arguments
									: JSON.stringify(tc.arguments ?? {}),
						},
					}));
			}
			if (Object.keys(delta).length === 0) {
				return;
			}
			const openAiChunk = {
				id: completionId,
				object: 'chat.completion.chunk',
				created: Math.floor(Date.now() / 1000),
				model,
				choices: [{ index: 0, delta, finish_reason: null }],
			};
			controller.enqueue(encoder.encode(`data: ${JSON.stringify(openAiChunk)}\n\n`));
		} catch {
			// Ignore malformed keepalive fragments.
		}
	};

	return new TransformStream<Uint8Array, Uint8Array>({
		transform(chunk, controller) {
			buffer += decoder.decode(chunk, { stream: true });
			const lines = buffer.split(/\r?\n/);
			buffer = lines.pop() ?? '';
			for (const line of lines) {
				emitLine(controller, line);
			}
		},
		flush(controller) {
			if (buffer.trim()) {
				emitLine(controller, buffer);
			}
			controller.enqueue(encoder.encode('data: [DONE]\n\n'));
		},
	});
}

function toOpenAiCompletionJson(model: string, rawResult: unknown): Record<string, unknown> {
	const result = (rawResult ?? {}) as {
		response?: string | null;
		tool_calls?: Array<{ id?: string; name?: string; arguments?: unknown; function?: { name?: string; arguments?: unknown } }>;
		choices?: unknown[];
	};
	if (Array.isArray(result.choices)) {
		return result as unknown as Record<string, unknown>;
	}
	const rawToolCalls = Array.isArray(result.tool_calls) ? result.tool_calls : [];
	const toolCalls = rawToolCalls
		.map((tc, index) => {
			const name = tc.function?.name ?? tc.name ?? '';
			const rawArgs = tc.function?.arguments ?? tc.arguments ?? {};
			return {
				id: tc.id || `call_${index}_${crypto.randomUUID().slice(0, 8)}`,
				type: 'function',
				function: {
					name,
					arguments: typeof rawArgs === 'string' ? rawArgs : JSON.stringify(rawArgs),
				},
			};
		})
		.filter((tc) => tc.function.name.length > 0);

	return {
		id: `chatcmpl-${crypto.randomUUID()}`,
		object: 'chat.completion',
		created: Math.floor(Date.now() / 1000),
		model,
		choices: [
			{
				index: 0,
				message: {
					role: 'assistant',
					content: typeof result.response === 'string' ? result.response : '',
					...(toolCalls.length > 0 ? { tool_calls: toolCalls } : {}),
				},
				finish_reason: toolCalls.length > 0 ? 'tool_calls' : 'stop',
			},
		],
	};
}

export default {
	async fetch(request: Request, env: DemoAiProxyEnv): Promise<Response> {
		const startedAt = Date.now();
		const url = new URL(request.url);
		const origin = request.headers.get('origin');
		const originAllowed = isOriginAllowed(origin, env.ALLOWED_ORIGINS);
		const cors = corsHeaders(origin, originAllowed);

		if (request.method === 'OPTIONS') {
			return new Response(null, { status: originAllowed ? 204 : 403, headers: cors });
		}

		if (!originAllowed) {
			return errorResponse(403, 'origin_not_allowed', 'Origin is not permitted to access this demo proxy.', cors);
		}

		if (url.pathname === '/health' && request.method === 'GET') {
			return jsonResponse({ ok: true }, 200, cors);
		}

		if (url.pathname === '/v1/models' && request.method === 'GET') {
			const models = parseList(env.ALLOWED_MODELS);
			const list = models.length > 0 ? models : [env.DEFAULT_MODEL?.trim() || DEFAULT_MODEL_FALLBACK];
			return jsonResponse(
				{
					object: 'list',
					data: list.map((id) => ({ id, object: 'model', owned_by: 'cloudflare-workers-ai' })),
				},
				200,
				cors,
			);
		}

		if (url.pathname === '/auth/session' && request.method === 'POST') {
			if (!env.TURNSTILE_SECRET_KEY || !env.SESSION_SIGNING_SECRET) {
				return errorResponse(400, 'turnstile_not_configured', 'Turnstile session auth is not enabled on this proxy.', cors);
			}
			try {
				const body = (await readBoundedJson(request, 4096)) as { turnstileToken?: unknown };
				const turnstileToken = typeof body?.turnstileToken === 'string' ? body.turnstileToken.trim() : '';
				if (!turnstileToken) {
					return errorResponse(400, 'missing_turnstile_token', 'Missing turnstileToken.', cors);
				}
				const clientIp = request.headers.get('cf-connecting-ip') ?? undefined;
				const form = new URLSearchParams();
				form.set('secret', env.TURNSTILE_SECRET_KEY);
				form.set('response', turnstileToken);
				if (clientIp) {
					form.set('remoteip', clientIp);
				}
				const verifyRes = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
					method: 'POST',
					body: form,
				});
				const verifyData = (await verifyRes.json()) as { success?: boolean };
				if (!verifyData.success) {
					return errorResponse(403, 'turnstile_failed', 'Human verification failed.', cors);
				}
				const token = await signSessionToken(env.SESSION_SIGNING_SECRET, SESSION_TTL_SECONDS);
				return jsonResponse({ token, expiresIn: SESSION_TTL_SECONDS }, 200, cors);
			} catch (err) {
				if (err instanceof BadRequestError || err instanceof PayloadTooLargeError) {
					return errorResponse(err.status, err.code, err.message, cors);
				}
				return errorResponse(500, 'auth_error', 'Verification service error.', cors);
			}
		}

		if (url.pathname === '/v1/chat/completions' && request.method === 'POST') {
			// 1. Optional Turnstile session verification.
			if (env.TURNSTILE_SECRET_KEY && env.SESSION_SIGNING_SECRET) {
				const sessionToken = request.headers.get('x-demo-session')?.trim() ?? '';
				const valid = sessionToken
					? await verifySessionToken(sessionToken, env.SESSION_SIGNING_SECRET)
					: false;
				if (!valid) {
					return errorResponse(401, 'invalid_session', 'Valid verification session required.', cors);
				}
			}

			// 2. Per-IP rate limiting via native binding when attached.
			if (env.RATE_LIMITER) {
				const ipHash = await hashClientIp(request.headers.get('cf-connecting-ip') ?? 'unknown');
				const outcome = await env.RATE_LIMITER.limit({ key: ipHash });
				if (!outcome.success) {
					console.log(JSON.stringify({ event: 'rate_limited', status: 429, durationMs: Date.now() - startedAt }));
					return errorResponse(
						429,
						'rate_limited',
						'Too many requests. Please wait a moment before sending another message.',
						cors,
					);
				}
			}

			// 3. Bounded read & strict payload clamping.
			const maxBodyBytes = parsePositiveInt(env.MAX_BODY_BYTES, DEFAULT_MAX_BODY_BYTES);
			let clamped: ClampedChatPayload;
			try {
				const raw = await readBoundedJson(request, maxBodyBytes);
				clamped = clampChatPayload(raw, env);
			} catch (err) {
				if (err instanceof BadRequestError || err instanceof PayloadTooLargeError) {
					return errorResponse(err.status, err.code, err.message, cors);
				}
				return errorResponse(400, 'invalid_request', 'Invalid request payload.', cors);
			}

			// 4. Invoke Workers AI via native binding (no API keys, zero prompt logging).
			try {
				const hasTools = clamped.tools.length > 0;
				const shouldStream = clamped.stream && !hasTools;
				const aiInputs: Record<string, unknown> = {
					messages: clamped.messages,
					max_tokens: clamped.max_tokens,
					...(hasTools ? { tools: clamped.tools } : {}),
					...(shouldStream ? { stream: true } : {}),
				};

				const aiResult = await env.AI.run(clamped.model, aiInputs);

				console.log(
					JSON.stringify({
						event: 'chat_completion',
						status: 200,
						model: clamped.model,
						stream: shouldStream,
						hasTools,
						durationMs: Date.now() - startedAt,
					}),
				);

				if (shouldStream && aiResult instanceof ReadableStream) {
					const transformed = aiResult.pipeThrough(createOpenAiSseTransform(clamped.model));
					return new Response(transformed, {
						status: 200,
						headers: {
							'Content-Type': 'text/event-stream; charset=utf-8',
							'Cache-Control': 'no-store',
							...cors,
						},
					});
				}

				return jsonResponse(toOpenAiCompletionJson(clamped.model, aiResult), 200, cors);
			} catch (err) {
				const quota = isQuotaError(err);
				const status = quota ? 429 : 502;
				const code = quota ? 'daily_quota_exceeded' : 'upstream_ai_error';
				console.log(
					JSON.stringify({
						event: 'chat_completion_error',
						status,
						code,
						model: clamped.model,
						durationMs: Date.now() - startedAt,
					}),
				);
				return errorResponse(
					status,
					code,
					quota
						? 'The shared daily free Cloud Demo AI quota (10,000 Neurons/day) has been reached. It resets at 00:00 UTC.'
						: 'Cloudflare Workers AI returned an error. Please try again.',
					cors,
				);
			}
		}

		return errorResponse(404, 'not_found', 'Not found.', cors);
	},
};
