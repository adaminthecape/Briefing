import { PipelineError } from '../../utils/errors.js';
import { parseJson } from '../../utils/json.js';
import type { ChatMessage, ChatReply, ToolCall, ToolDefinition } from '../openai.js';

/**
 * The start of the JSON object the local model writes. Constrained decoding writes it in advance, so
 * the model only chooses the tool value.
 */
export const TOOL_KEY_PREFIX = '{"tool":';

export interface LocalMessage {
	role: 'system' | 'user' | 'assistant';
	content: string;
}

const RESPONSE_CONTRACT = [
	'Reply with ONLY one JSON object, with no prose and no code fences.',
	'To use a tool: {"tool": "<name>", "args": {...}}',
	'If no tool is needed: {"tool": null, "reply": "<reply text>"}',
].join('\n');

// Repeated at the end of the latest user turn, because small local models otherwise call a tool for
// questions and greetings. Stating it only in the system text was not enough.
const TOOL_USE_REMINDER =
	'Reply with a tool only if I ask for a change to this task. Otherwise reply with {"tool": null, "reply": "..."}.';

const PARTIAL_REPLY_START = /^\s*null\s*,\s*"reply"\s*:\s*"/;
const STRING_ESCAPES: Record<string, string> = {
	'"': '"',
	'\\': '\\',
	'/': '/',
	b: '\b',
	f: '\f',
	n: '\n',
	r: '\r',
	t: '\t',
};

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseOrUndefined(json: string): unknown {
	try {
		return parseJson(json, 'Local model output');
	} catch {
		return undefined;
	}
}

function parseArguments(raw: string): Record<string, unknown> {
	const parsed = parseOrUndefined(raw.trim() || '{}');
	return isRecord(parsed) ? parsed : {};
}

function toolCallJson(call: ToolCall): string {
	return JSON.stringify({ tool: call.name, args: parseArguments(call.arguments) });
}

function replyJson(content: string): string {
	return JSON.stringify({ tool: null, reply: content });
}

function formatLocalTools(tools: readonly ToolDefinition[]): string {
	if (tools.length === 0) return '';
	const lines = tools.map((tool) => {
		const params = isRecord(tool.parameters) ? tool.parameters : {};
		const props = isRecord(params.properties) ? Object.keys(params.properties) : [];
		const required = Array.isArray(params.required)
			? new Set(params.required.filter((item): item is string => typeof item === 'string'))
			: new Set<string>();
		const argList = props
			.map((name) => (required.has(name) ? `${name} (required)` : name))
			.join(', ');
		return `- ${tool.name}(${argList}): ${tool.description}`;
	});
	return ['Available tools:', ...lines].join('\n');
}

/**
 * Converts a conversation into the text-only form a local model sees. When tools are enabled (or
 * omitted for legacy callers), the JSON response contract is appended to the system text and
 * repeated at the end of the latest user turn. When `tools` is explicitly `[]` (no-tools mode),
 * messages pass through as plain chat without JSON tool instructions.
 */
export function toLocalMessages(
	messages: ChatMessage[],
	tools?: readonly ToolDefinition[],
): LocalMessage[] {
	const useToolContract = tools === undefined || tools.length > 0;
	const systemText = messages
		.filter((message) => message.role === 'system')
		.map((message) => message.content)
		.join('\n\n');
	const toolsText = tools && tools.length > 0 ? formatLocalTools(tools) : '';
	const systemParts = [systemText, ...(useToolContract ? [toolsText, RESPONSE_CONTRACT] : [])].filter(
		(part) => part !== '',
	);
	const local: LocalMessage[] =
		systemParts.length > 0 ? [{ role: 'system', content: systemParts.join('\n\n') }] : [];

	for (const message of messages) {
		if (message.role === 'user') {
			local.push({ role: 'user', content: message.content });
		} else if (message.role === 'tool') {
			local.push({ role: 'user', content: `Tool result: ${message.content}` });
		} else if (message.role === 'assistant') {
			const calls = message.toolCalls ?? [];
			local.push({
				role: 'assistant',
				content:
					useToolContract && calls.length > 0
						? calls.map(toolCallJson).join('\n')
						: useToolContract
							? replyJson(message.content)
							: message.content,
			});
		}
	}
	if (useToolContract) {
		for (let i = local.length - 1; i >= 0; i--) {
			const message = local[i]!;
			if (message.role === 'user') {
				local[i] = { role: 'user', content: `${message.content}\n\n${TOOL_USE_REMINDER}` };
				break;
			}
		}
	}
	return local;
}

/** The first balanced `{...}` in the text, ignoring braces inside JSON strings. */
function firstJsonObject(text: string): string | null {
	const start = text.indexOf('{');
	if (start < 0) return null;
	let depth = 0;
	let inString = false;
	for (let i = start; i < text.length; i++) {
		const ch = text.charAt(i);
		if (inString) {
			if (ch === '\\') i++;
			else if (ch === '"') inString = false;
		} else if (ch === '"') {
			inString = true;
		} else if (ch === '{') {
			depth++;
		} else if (ch === '}') {
			depth--;
			if (depth === 0) return text.slice(start, i + 1);
		}
	}
	return null;
}

/**
 * Reads the model's output after `TOOL_KEY_PREFIX` into a reply. Text that is not a JSON object is
 * returned as the reply, so a malformed answer still reaches the user.
 */
export function parseLocalReply(
	generated: string,
	allowedToolNames: readonly string[],
	callId: string,
): ChatReply {
	const json = firstJsonObject(TOOL_KEY_PREFIX + generated);
	const parsed = json === null ? undefined : parseOrUndefined(json);
	if (!isRecord(parsed)) {
		const partial = partialReplyText(generated).trim();
		return { content: partial || generated.trim(), toolCalls: [] };
	}

	const tool = parsed.tool;
	if (typeof tool === 'string') {
		if (!allowedToolNames.includes(tool)) {
			throw new PipelineError(`The local model called unknown tool "${tool}".`);
		}
		return {
			content: '',
			toolCalls: [
				{
					id: callId,
					name: tool,
					arguments: JSON.stringify(isRecord(parsed.args) ? parsed.args : {}),
				},
			],
		};
	}

	const reply = typeof parsed.reply === 'string' ? parsed.reply.trim() : '';
	return { content: reply, toolCalls: [] };
}

/**
 * The reply text decoded so far, while the model writes `null, "reply": "..."`. Returns the empty
 * string for tool calls. Escapes that are not complete yet are left for the next call.
 */
export function partialReplyText(generated: string): string {
	const start = PARTIAL_REPLY_START.exec(generated);
	if (!start) return '';

	let out = '';
	for (let i = start[0].length; i < generated.length; i++) {
		const ch = generated.charAt(i);
		if (ch === '"') break;
		if (ch !== '\\') {
			out += ch;
			continue;
		}
		if (i + 1 >= generated.length) break;
		const next = generated.charAt(i + 1);
		if (next === 'u') {
			const hex = generated.slice(i + 2, i + 6);
			if (hex.length < 4) break;
			const code = Number.parseInt(hex, 16);
			if (Number.isNaN(code)) break;
			out += String.fromCharCode(code);
			i += 5;
			continue;
		}
		out += STRING_ESCAPES[next] ?? next;
		i++;
	}
	return out;
}
