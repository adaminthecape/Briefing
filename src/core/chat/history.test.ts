import { describe, expect, it } from 'vitest';
import type { DirEntry, FileSystemInterface } from '../ports.js';
import { ChatHistoryStore } from './history.js';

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
});
