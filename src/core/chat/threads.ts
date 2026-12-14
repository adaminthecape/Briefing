import { z } from 'zod';
import type { FileSystemInterface } from '../ports.js';
import { AppError, formatZodIssues } from '../utils/errors.js';
import { parseJson } from '../utils/json.js';
import { localTimestamp } from '../utils/time.js';
import { CHAT_HISTORY_DIR, ChatHistoryStore, DEFAULT_CHAT_HISTORY_KEY } from './history.js';

export const CHAT_THREADS_INDEX_KEY = `${CHAT_HISTORY_DIR}/threads.json`;
export const CHAT_THREADS_DIR = `${CHAT_HISTORY_DIR}/threads`;
export const DEFAULT_THREAD_TITLE = 'New Chat';

export const AttachedChatArticleSchema = z.object({
	id: z.string().min(1),
	title: z.string().min(1),
	contextText: z.string().min(1),
	isSummarized: z.boolean().optional(),
});
export type AttachedChatArticle = z.infer<typeof AttachedChatArticleSchema>;

export const ChatThreadMetaSchema = z.object({
	id: z.string().min(1),
	title: z.string().min(1),
	updatedAt: z.string().min(1),
	systemPrompt: z.string().optional(),
	attachedArticle: AttachedChatArticleSchema.optional(),
});
export type ChatThreadMeta = z.infer<typeof ChatThreadMetaSchema>;

export const ChatThreadsIndexSchema = z.object({
	version: z.literal(1),
	activeThreadId: z.string().min(1),
	threads: z.array(ChatThreadMetaSchema),
});
export type ChatThreadsIndex = z.infer<typeof ChatThreadsIndexSchema>;

function threadKey(id: string): string {
	return `${CHAT_THREADS_DIR}/${id}.json`;
}

function createThreadId(): string {
	const rand = Math.random().toString(36).slice(2, 8);
	return `thread-${Date.now().toString(36)}-${rand}`;
}

export function deriveThreadTitle(text: string): string {
	const singleLine = text.replace(/\s+/g, ' ').trim();
	if (!singleLine) {
		return DEFAULT_THREAD_TITLE;
	}
	return singleLine.length > 48 ? `${singleLine.slice(0, 45).trimEnd()}...` : singleLine;
}

/**
 * Manages multiple named chat conversations backed by `FileSystemInterface`.
 * Automatically migrates legacy single-file `chat/history.json` into the initial thread.
 */
export class ChatThreadStore {
	constructor(private readonly fs: FileSystemInterface) {}

	async loadIndex(): Promise<ChatThreadsIndex> {
		const raw = await this.fs.readTextIfExists(CHAT_THREADS_INDEX_KEY);
		if (raw) {
			const parsed = ChatThreadsIndexSchema.safeParse(
				parseJson(raw, `Chat threads (${CHAT_THREADS_INDEX_KEY})`),
			);
			if (!parsed.success) {
				throw new AppError(
					`Invalid chat threads index: ${formatZodIssues(parsed.error)}`,
					'failed',
				);
			}
			if (parsed.data.threads.length > 0) {
				const activeExists = parsed.data.threads.some(
					(t) => t.id === parsed.data.activeThreadId,
				);
				if (activeExists) {
					return parsed.data;
				}
				return this.saveIndex({
					...parsed.data,
					activeThreadId: parsed.data.threads[0].id,
				});
			}
		}

		// First-time init (or empty index): migrate legacy history if present.
		const defaultId = createThreadId();
		const legacy = new ChatHistoryStore(this.fs, DEFAULT_CHAT_HISTORY_KEY);
		const legacyTurns = await legacy.load();
		let title = DEFAULT_THREAD_TITLE;
		if (legacyTurns.length > 0) {
			const threadStore = this.getHistoryStore(defaultId);
			await threadStore.save(legacyTurns);
			const firstUser = legacyTurns.find((t) => t.role === 'user');
			if (firstUser) {
				title = deriveThreadTitle(firstUser.text);
			}
		}
		const initial: ChatThreadsIndex = {
			version: 1,
			activeThreadId: defaultId,
			threads: [
				{
					id: defaultId,
					title,
					updatedAt: localTimestamp(),
				},
			],
		};
		return this.saveIndex(initial);
	}

	async saveIndex(index: ChatThreadsIndex): Promise<ChatThreadsIndex> {
		const parsed = ChatThreadsIndexSchema.safeParse(index);
		if (!parsed.success) {
			throw new AppError(
				`Invalid chat threads index: ${formatZodIssues(parsed.error)}`,
				'invalid',
			);
		}
		await this.fs.ensureDirectory(CHAT_HISTORY_DIR);
		await this.fs.writeText(CHAT_THREADS_INDEX_KEY, JSON.stringify(parsed.data, null, 2));
		return parsed.data;
	}

	getHistoryStore(threadId: string): ChatHistoryStore {
		return new ChatHistoryStore(this.fs, threadKey(threadId));
	}

	async createThread(title = DEFAULT_THREAD_TITLE, systemPrompt?: string): Promise<ChatThreadsIndex> {
		const index = await this.loadIndex();
		const id = createThreadId();
		const nextThread: ChatThreadMeta = {
			id,
			title: title.trim() || DEFAULT_THREAD_TITLE,
			updatedAt: localTimestamp(),
			...(systemPrompt?.trim() ? { systemPrompt: systemPrompt.trim() } : {}),
		};
		return this.saveIndex({
			version: 1,
			activeThreadId: id,
			threads: [nextThread, ...index.threads],
		});
	}

	async selectThread(threadId: string): Promise<ChatThreadsIndex> {
		const index = await this.loadIndex();
		if (!index.threads.some((t) => t.id === threadId)) {
			throw new AppError(`Chat thread "${threadId}" not found.`, 'not_found');
		}
		if (index.activeThreadId === threadId) {
			return index;
		}
		return this.saveIndex({
			...index,
			activeThreadId: threadId,
		});
	}

	async renameThread(threadId: string, title: string): Promise<ChatThreadsIndex> {
		const index = await this.loadIndex();
		const trimmed = title.trim();
		if (!trimmed) {
			throw new AppError('Thread title cannot be empty.', 'invalid');
		}
		const threads = index.threads.map((t) =>
			t.id === threadId ? { ...t, title: trimmed, updatedAt: localTimestamp() } : t,
		);
		return this.saveIndex({ ...index, threads });
	}

	async updateSystemPrompt(threadId: string, systemPrompt: string): Promise<ChatThreadsIndex> {
		const index = await this.loadIndex();
		const trimmed = systemPrompt.trim();
		const threads = index.threads.map((t) =>
			t.id === threadId
				? {
						...t,
						systemPrompt: trimmed || undefined,
						updatedAt: localTimestamp(),
					}
				: t,
		);
		return this.saveIndex({ ...index, threads });
	}

	async updateAttachedArticle(
		threadId: string,
		attachedArticle: AttachedChatArticle | undefined,
	): Promise<ChatThreadsIndex> {
		const index = await this.loadIndex();
		const threads = index.threads.map((t) =>
			t.id === threadId
				? {
						...t,
						attachedArticle,
						updatedAt: localTimestamp(),
					}
				: t,
		);
		return this.saveIndex({ ...index, threads });
	}

	async touchThread(threadId: string, firstUserText?: string): Promise<ChatThreadsIndex> {
		const index = await this.loadIndex();
		const threads = index.threads.map((t) => {
			if (t.id !== threadId) {
				return t;
			}
			const nextTitle =
				t.title === DEFAULT_THREAD_TITLE && firstUserText
					? deriveThreadTitle(firstUserText)
					: t.title;
			return {
				...t,
				title: nextTitle,
				updatedAt: localTimestamp(),
			};
		});
		return this.saveIndex({ ...index, threads });
	}

	async deleteThread(threadId: string): Promise<ChatThreadsIndex> {
		const index = await this.loadIndex();
		const remaining = index.threads.filter((t) => t.id !== threadId);
		await this.fs.removePath(threadKey(threadId)).catch(() => {});

		if (remaining.length === 0) {
			const freshId = createThreadId();
			return this.saveIndex({
				version: 1,
				activeThreadId: freshId,
				threads: [
					{
						id: freshId,
						title: DEFAULT_THREAD_TITLE,
						updatedAt: localTimestamp(),
					},
				],
			});
		}

		const nextActive =
			index.activeThreadId === threadId ? remaining[0].id : index.activeThreadId;
		return this.saveIndex({
			version: 1,
			activeThreadId: nextActive,
			threads: remaining,
		});
	}
}
