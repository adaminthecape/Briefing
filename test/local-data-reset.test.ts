import { describe, expect, it, vi } from 'vitest';
import {
	clearAllLocalData,
	type ClearLocalDataDeps,
} from '../frontend/src/services/localDataReset.js';

function createMockIndexedDb(dbNames: string[]) {
	const clearedStores: string[] = [];
	const deletedDbs: string[] = [];

	const idb: NonNullable<ClearLocalDataDeps['indexedDB']> = {
		databases: vi.fn().mockResolvedValue(dbNames.map((name) => ({ name }))),
		open: vi.fn().mockImplementation(() => {
			const req: Record<string, unknown> = {};
			queueMicrotask(() => {
				const db = {
					objectStoreNames: {
						contains: (name: string) => name === 'files' || name === 'settings',
					},
					transaction: () => {
						const tx: Record<string, unknown> = {
							objectStore: (name: string) => ({
								clear: () => {
									clearedStores.push(name);
								},
							}),
						};
						queueMicrotask(() => {
							if (typeof tx.oncomplete === 'function') {
								(tx.oncomplete as () => void)();
							}
						});
						return tx;
					},
					close: vi.fn(),
				};
				req.result = db;
				if (typeof req.onsuccess === 'function') {
					(req.onsuccess as () => void)();
				}
			});
			return req as unknown as IDBOpenDBRequest;
		}),
		deleteDatabase: vi.fn().mockImplementation((name: string) => {
			deletedDbs.push(name);
			const req: Record<string, unknown> = {};
			queueMicrotask(() => {
				if (typeof req.onsuccess === 'function') {
					(req.onsuccess as () => void)();
				}
			});
			return req as unknown as IDBOpenDBRequest;
		}),
	};

	return { idb, clearedStores, deletedDbs };
}

describe('clearAllLocalData', () => {
	it('clears storage, IndexedDB databases, Cache Storage, stops media, and reloads', async () => {
		const localClear = vi.fn();
		const sessionClear = vi.fn();
		const stopMedia = vi.fn();
		const reload = vi.fn();
		const { idb, clearedStores, deletedDbs } = createMockIndexedDb([
			'briefing-storage',
			'extra-cache-db',
		]);
		const cacheDelete = vi.fn().mockResolvedValue(true);
		const caches = {
			keys: vi.fn().mockResolvedValue(['transformers-cache', 'kokoro-voices']),
			delete: cacheDelete,
		};

		const result = await clearAllLocalData({
			reloadAfter: true,
			deps: {
				localStorage: { clear: localClear },
				sessionStorage: { clear: sessionClear },
				indexedDB: idb,
				caches,
				stopMedia,
				reload,
			},
		});

		expect(stopMedia).toHaveBeenCalledTimes(1);
		expect(localClear).toHaveBeenCalledTimes(1);
		expect(sessionClear).toHaveBeenCalledTimes(1);
		expect(clearedStores).toEqual(['files', 'settings']);
		expect(deletedDbs).toEqual(['briefing-storage', 'extra-cache-db']);
		expect(cacheDelete).toHaveBeenCalledWith('transformers-cache');
		expect(cacheDelete).toHaveBeenCalledWith('kokoro-voices');
		expect(reload).toHaveBeenCalledTimes(1);
		expect(result).toEqual({
			clearedLocalStorage: true,
			clearedSessionStorage: true,
			deletedDatabases: ['briefing-storage', 'extra-cache-db'],
			deletedCaches: ['transformers-cache', 'kokoro-voices'],
		});
	});

	it('falls back to deleting briefing-storage when indexedDB.databases is unavailable', async () => {
		const { idb, deletedDbs } = createMockIndexedDb([]);
		delete idb.databases;
		const reload = vi.fn();

		const result = await clearAllLocalData({
			reloadAfter: false,
			deps: {
				localStorage: null,
				sessionStorage: null,
				indexedDB: idb,
				caches: null,
				stopMedia: vi.fn(),
				reload,
			},
		});

		expect(deletedDbs).toEqual(['briefing-storage']);
		expect(result.deletedDatabases).toEqual(['briefing-storage']);
		expect(reload).not.toHaveBeenCalled();
	});
});
