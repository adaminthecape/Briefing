import { z } from 'zod';
import type { FileSystemInterface } from '../ports.js';
import { AppError, formatZodIssues } from '../utils/errors.js';
import { parseJson } from '../utils/json.js';
import { localTimestamp } from '../utils/time.js';

export const CHAT_HISTORY_DIR = 'chat';
export const DEFAULT_CHAT_HISTORY_KEY = 'chat/history.json';

export const StoredChatToolCallSchema = z.object({
	name: z.string().min(1),
	ok: z.boolean(),
	detail: z.string().default(''),
});
export type StoredChatToolCall = z.infer<typeof StoredChatToolCallSchema>;

export const StoredChatTurnSchema = z.object({
	role: z.enum(['user', 'assistant']),
	text: z.string(),
	reasoning: z.string().optional(),
	model: z.string().optional(),
	tools: z.array(StoredChatToolCallSchema).optional(),
	created_at: z.string().min(1),
});
export type StoredChatTurn = z.infer<typeof StoredChatTurnSchema>;

export const StoredChatHistorySchema = z.object({
	version: z.literal(1),
	updatedAt: z.string().min(1),
	turns: z.array(StoredChatTurnSchema),
});
export type StoredChatHistory = z.infer<typeof StoredChatHistorySchema>;

export class ChatHistoryStore {
	constructor(
		private readonly fs: FileSystemInterface,
		private readonly key: string = DEFAULT_CHAT_HISTORY_KEY,
	) {}

	async load(): Promise<StoredChatTurn[]> {
		const raw = await this.fs.readTextIfExists(this.key);
		if (!raw) return [];
		const parsed = StoredChatHistorySchema.safeParse(
			parseJson(raw, `Chat history (${this.key})`),
		);
		if (!parsed.success) {
			throw new AppError(
				`Invalid chat history "${this.key}": ${formatZodIssues(parsed.error)}`,
				'failed',
			);
		}
		return parsed.data.turns;
	}

	async save(turns: readonly StoredChatTurn[]): Promise<StoredChatTurn[]> {
		const payload: StoredChatHistory = {
			version: 1,
			updatedAt: localTimestamp(),
			turns: [...turns],
		};
		const parsed = StoredChatHistorySchema.safeParse(payload);
		if (!parsed.success) {
			throw new AppError(
				`Invalid chat turns: ${formatZodIssues(parsed.error)}`,
				'invalid',
			);
		}
		const dir = this.key.includes('/') ? this.key.slice(0, this.key.lastIndexOf('/')) : CHAT_HISTORY_DIR;
		await this.fs.ensureDirectory(dir);
		await this.fs.writeText(this.key, JSON.stringify(parsed.data, null, 2));
		return parsed.data.turns;
	}

	async appendTurn(turn: StoredChatTurn): Promise<StoredChatTurn[]> {
		const turns = await this.load();
		turns.push(turn);
		return this.save(turns);
	}

	async dropTrailingAssistantTurns(): Promise<StoredChatTurn[]> {
		const turns = await this.load();
		while (turns.length > 0 && turns[turns.length - 1].role === 'assistant') {
			turns.pop();
		}
		return this.save(turns);
	}

	async truncateFrom(index: number): Promise<StoredChatTurn[]> {
		const turns = await this.load();
		const bounded = Math.max(0, Math.min(index, turns.length));
		return this.save(turns.slice(0, bounded));
	}

	async editUserTurnAndTruncate(index: number, newText: string, createdAt: string): Promise<StoredChatTurn[]> {
		const turns = await this.load();
		if (index < 0 || index >= turns.length) {
			throw new AppError(`Chat turn index ${index} is out of range.`, 'invalid');
		}
		const kept = turns.slice(0, index);
		kept.push({
			role: 'user',
			text: newText,
			created_at: createdAt,
		});
		return this.save(kept);
	}

	async clear(): Promise<void> {
		await this.save([]);
	}
}
