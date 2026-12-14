import { describe, expect, it } from 'vitest';
import type { DirEntry, FileSystemInterface } from '../ports.js';
import { buildSystemPromptWithArticle, formatBriefingForChat } from './article-context.js';
import { ChatHistoryStore } from './history.js';
import { ChatThreadStore } from './threads.js';

function createMemoryFs(): FileSystemInterface {
	const files = new Map<string, string>();
	return {
		async readText(key) {
			const v = files.get(key);
			if (v === undefined) throw new Error(`Missing: ${key}`);
			return v;
		},
		async readTextIfExists(key) {
			return files.get(key) ?? null;
		},
		async writeText(key, content) {
			files.set(key, content);
		},
		async createTextIfMissing(key, content) {
			if (files.has(key)) return false;
			files.set(key, content);
			return true;
		},
		async appendText(key, content) {
			files.set(key, (files.get(key) ?? '') + content);
		},
		async listDirectory(): Promise<DirEntry[]> {
			return [];
		},
		async ensureDirectory() {},
		async createDirectoryIfMissing() {
			return true;
		},
		async fileExists(key) {
			return files.has(key);
		},
		async moveFile(fromKey, toKey) {
			const v = files.get(fromKey);
			if (v === undefined) throw new Error(`Missing: ${fromKey}`);
			files.set(toKey, v);
			files.delete(fromKey);
		},
		async removePath(key) {
			files.delete(key);
		},
	};
}

describe('ChatHistoryStore', () => {
	it('loads empty array when missing, appends turns, drops trailing assistant turns, and clears', async () => {
		const fs = createMemoryFs();
		const store = new ChatHistoryStore(fs);

		expect(await store.load()).toEqual([]);

		await store.appendTurn({
			role: 'user',
			text: 'Hello',
			created_at: '2026-12-14T00:00:00Z',
		});
		await store.appendTurn({
			role: 'assistant',
			text: 'Hi there!',
			created_at: '2026-12-14T00:00:01Z',
		});

		const loaded = await store.load();
		expect(loaded).toHaveLength(2);
		expect(loaded[1].text).toBe('Hi there!');

		const afterDrop = await store.dropTrailingAssistantTurns();
		expect(afterDrop).toHaveLength(1);
		expect(afterDrop[0].role).toBe('user');

		await store.clear();
		expect(await store.load()).toEqual([]);
	});

	it('truncates and edits user turns cleanly', async () => {
		const fs = createMemoryFs();
		const store = new ChatHistoryStore(fs);

		await store.save([
			{ role: 'user', text: 'First', created_at: '2026-12-14T00:00:00Z' },
			{
				role: 'assistant',
				text: 'Reply 1',
				reasoning: 'Thought 1',
				model: 'gpt-4o',
				created_at: '2026-12-14T00:00:01Z',
			},
			{ role: 'user', text: 'Second', created_at: '2026-12-14T00:00:02Z' },
		]);

		const edited = await store.editUserTurnAndTruncate(0, 'First edited', '2026-12-14T00:00:03Z');
		expect(edited).toEqual([
			{ role: 'user', text: 'First edited', created_at: '2026-12-14T00:00:03Z' },
		]);
	});
});

describe('ChatThreadStore', () => {
	it('migrates legacy history, creates, renames, touches, and deletes threads', async () => {
		const fs = createMemoryFs();
		const legacy = new ChatHistoryStore(fs);
		await legacy.appendTurn({
			role: 'user',
			text: 'Legacy question about architecture',
			created_at: '2026-12-14T00:00:00Z',
		});

		const threads = new ChatThreadStore(fs);
		const initial = await threads.loadIndex();
		expect(initial.threads).toHaveLength(1);
		expect(initial.threads[0].title).toBe('Legacy question about architecture');

		const migratedTurns = await threads.getHistoryStore(initial.activeThreadId).load();
		expect(migratedTurns).toHaveLength(1);

		const withSecond = await threads.createThread();
		expect(withSecond.threads).toHaveLength(2);
		expect(withSecond.activeThreadId).toBe(withSecond.threads[0].id);

		const touched = await threads.touchThread(withSecond.activeThreadId, 'Explain WebGPU');
		expect(touched.threads[0].title).toBe('Explain WebGPU');

		const renamed = await threads.renameThread(withSecond.activeThreadId, 'WebGPU Notes');
		expect(renamed.threads[0].title).toBe('WebGPU Notes');

		const afterDelete = await threads.deleteThread(withSecond.activeThreadId);
		expect(afterDelete.threads).toHaveLength(1);
		expect(afterDelete.activeThreadId).toBe(initial.threads[0].id);
	});

	it('persists and clears attached articles on a thread', async () => {
		const fs = createMemoryFs();
		const threads = new ChatThreadStore(fs);
		const initial = await threads.loadIndex();
		const threadId = initial.activeThreadId;

		const attached = {
			id: 'sample-article',
			title: 'Sample Article',
			contextText: 'Title: Sample Article\n\nKey content here.',
			isSummarized: true,
		};

		const updated = await threads.updateAttachedArticle(threadId, attached);
		expect(updated.threads[0].attachedArticle).toEqual(attached);

		// Reloading from storage preserves the attached article.
		const reloaded = await new ChatThreadStore(fs).loadIndex();
		expect(reloaded.threads[0].attachedArticle).toEqual(attached);

		const detached = await threads.updateAttachedArticle(threadId, undefined);
		expect(detached.threads[0].attachedArticle).toBeUndefined();
	});
});

describe('chat article context helpers', () => {
	it('formats a briefing record and combines it with an optional base system prompt', () => {
		const formatted = formatBriefingForChat({
			id: 'art-1',
			title: 'Local-First Architecture',
			byline: 'Jane Doe',
			sourceUrl: 'https://example.com/local-first',
			wordCount: 8,
			sections: [
				{ id: 'sec-1', index: 0, heading: 'Intro', text: 'Local-first keeps data on device.', wordCount: 5 },
				{ id: 'sec-2', index: 1, text: 'Sync happens later.', wordCount: 3 },
			],
			summary: {
				headline: 'Local-First Architecture',
				summary: 'Short summary',
				takeaways: ['Takeaway 1'],
				spokenScript: 'Short script',
				estimatedListenSeconds: 10,
				source: 'extractive',
			},
			createdAt: '2026-12-14T00:00:00Z',
			updatedAt: '2026-12-14T00:00:00Z',
		});

		expect(formatted).toContain('Title: Local-First Architecture');
		expect(formatted).toContain('Byline: Jane Doe');
		expect(formatted).toContain('[Section 1: Intro]');
		expect(formatted).toContain('[Section 2]');

		expect(buildSystemPromptWithArticle('Be concise.', undefined)).toBe('Be concise.');
		expect(buildSystemPromptWithArticle(undefined, undefined)).toBeUndefined();

		const combined = buildSystemPromptWithArticle('Be concise.', {
			id: 'art-1',
			title: 'Local-First Architecture',
			contextText: formatted,
		});
		expect(combined).toContain('Be concise.');
		expect(combined).toContain('Attached article for reference ("Local-First Architecture")');
		expect(combined).toContain('Local-First Architecture');
	});
});
