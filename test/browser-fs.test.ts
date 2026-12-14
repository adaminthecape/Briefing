import { beforeAll, describe, expect, it } from 'vitest';
import { IndexedDbFileSystem } from '../src/browser/fs/file-system.js';
import { IndexedDbFolderInspector } from '../src/browser/fs/folders.js';
import { IndexedDbSettingsStore } from '../src/browser/fs/settings.js';
import { BrowserCredentialStore } from '../src/browser/env/credentials.js';
import { ensureDefaultBrowserIntegration } from '../src/browser/composition.js';
import { AppConfigStore } from '../src/core/config/app-config.js';
import { BROWSER_STT_MODEL_PRESETS, BrowserSttClient } from '../src/browser/speech/client.js';

type KeyRangeLike = {
	lower: string;
	upper: string;
	lowerOpen: boolean;
	upperOpen: boolean;
};

function createFakeIdbFactory(): IDBFactory {
	const dbs = new Map<string, Map<string, Map<string, unknown>>>();

	function makeReq<T>(run: () => T): IDBRequest<T> {
		const req: Partial<IDBRequest<T>> = {
			result: undefined,
			error: null,
			onsuccess: null,
			onerror: null,
		};
		queueMicrotask(() => {
			try {
				(req as { result: T }).result = run();
				req.onsuccess?.call(req as IDBRequest<T>, new Event('success') as IDBRequestEventMap['success']);
			} catch (err) {
				(req as { error: DOMException }).error = err as DOMException;
				req.onerror?.call(req as IDBRequest<T>, new Event('error') as IDBRequestEventMap['error']);
			}
		});
		return req as IDBRequest<T>;
	}

	function inRange(key: string, range?: KeyRangeLike): boolean {
		if (!range) return true;
		if (range.lowerOpen ? key <= range.lower : key < range.lower) return false;
		if (range.upperOpen ? key >= range.upper : key > range.upper) return false;
		return true;
	}

	return {
		open(name: string) {
			const req: Partial<IDBOpenDBRequest> = {
				result: undefined,
				error: null,
				onupgradeneeded: null,
				onsuccess: null,
				onerror: null,
			};
			queueMicrotask(() => {
				let stores = dbs.get(name);
				const isNew = !stores;
				if (!stores) {
					stores = new Map();
					dbs.set(name, stores);
				}
				const db = {
					objectStoreNames: {
						contains: (storeName: string) => stores!.has(storeName),
					},
					createObjectStore(storeName: string) {
						if (!stores!.has(storeName)) {
							stores!.set(storeName, new Map());
						}
						return {} as IDBObjectStore;
					},
					transaction(storeName: string) {
						const map = stores!.get(storeName)!;
						const tx: Partial<IDBTransaction> = {
							oncomplete: null,
							onerror: null,
							onabort: null,
							objectStore() {
								return {
									get: (key: string) => makeReq(() => map.get(key)),
									put: (val: Record<string, unknown>) => {
										const key = (val.path ?? val.id) as string;
										return makeReq(() => {
											map.set(key, val);
											return key;
										});
									},
									delete: (key: string) =>
										makeReq(() => {
											map.delete(key);
											return undefined;
										}),
									getAll: (range?: KeyRangeLike) =>
										makeReq(() =>
											[...map.entries()]
												.filter(([k]) => inRange(k, range))
												.map(([, v]) => v),
										),
									getAllKeys: (range?: KeyRangeLike) =>
										makeReq(() =>
											[...map.keys()].filter((k) => inRange(k, range)),
										),
								} as unknown as IDBObjectStore;
							},
						};
						queueMicrotask(() => {
							setTimeout(() => {
								tx.oncomplete?.call(tx as IDBTransaction, new Event('complete'));
							}, 0);
						});
						return tx as IDBTransaction;
					},
				} as unknown as IDBDatabase;
				(req as { result: IDBDatabase }).result = db;
				if (isNew) {
					req.onupgradeneeded?.call(
						req as IDBOpenDBRequest,
						new Event('upgradeneeded') as IDBVersionChangeEvent,
					);
				}
				req.onsuccess?.call(req as IDBOpenDBRequest, new Event('success') as IDBRequestEventMap['success']);
			});
			return req as IDBOpenDBRequest;
		},
	} as unknown as IDBFactory;
}

beforeAll(() => {
	if (typeof globalThis.IDBKeyRange === 'undefined') {
		(globalThis as Record<string, unknown>).IDBKeyRange = {
			bound(lower: string, upper: string, lowerOpen = false, upperOpen = false) {
				return { lower, upper, lowerOpen, upperOpen };
			},
		};
	}
});

describe('IndexedDbFileSystem', () => {
	it('writes, reads, appends, lists, moves, and removes files', async () => {
		const fs = new IndexedDbFileSystem('prepbench', 'test-db', createFakeIdbFactory());

		await fs.writeText('categories/work/data.json', '{"ok":true}');
		expect(await fs.fileExists('categories/work/data.json')).toBe(true);
		expect(await fs.readText('categories/work/data.json')).toBe('{"ok":true}');
		expect(await fs.readTextIfExists('missing.txt')).toBeNull();

		// createTextIfMissing does not overwrite existing files
		expect(await fs.createTextIfMissing('categories/work/data.json', 'nope')).toBe(false);
		expect(await fs.createTextIfMissing('categories/work/notes.md', 'hello')).toBe(true);

		await fs.appendText('categories/work/notes.md', ' world');
		expect(await fs.readText('categories/work/notes.md')).toBe('hello world');

		const entries = await fs.listDirectory('categories/work');
		expect(entries.map((e) => e.name).sort()).toEqual(['data.json', 'notes.md']);

		await fs.moveFile('categories/work/notes.md', 'categories/work/renamed.md');
		expect(await fs.fileExists('categories/work/notes.md')).toBe(false);
		expect(await fs.readText('categories/work/renamed.md')).toBe('hello world');

		await fs.removePath('categories/work');
		expect(await fs.listDirectory('categories/work')).toEqual([]);
	});

	it('rejects paths escaping the workspace root', async () => {
		const fs = new IndexedDbFileSystem('prepbench', 'test-escape-db', createFakeIdbFactory());
		await expect(fs.readText('../secret.txt')).rejects.toThrow(/escapes/i);
	});
});

describe('IndexedDbSettingsStore & IndexedDbFolderInspector', () => {
	it('persists and reads settings JSON via the shared file system', async () => {
		const fs = new IndexedDbFileSystem('prepbench', 'test-settings-db', createFakeIdbFactory());
		const store = new IndexedDbSettingsStore(fs);
		expect(await store.read()).toBeNull();
		await store.write({ version: 1, workspaces: { default: { name: 'Default' } } });
		expect(await store.read()).toEqual({
			version: 1,
			workspaces: { default: { name: 'Default' } },
		});
		expect(await fs.readTextIfExists('data/settings.json')).toContain('"Default"');
	});

	it('treats virtual browser workspace paths as existing and writable', async () => {
		const inspector = new IndexedDbFolderInspector();
		expect(await inspector.nearestExisting('workspaces/default')).toEqual({
			path: 'workspaces/default',
			exists: true,
			isDirectory: true,
		});
		expect(await inspector.isWritable('workspaces/default')).toBe(true);
	});
});

describe('BrowserCredentialStore & BrowserSttClient', () => {
	it('refuses to store or return API keys in browser mode', async () => {
		const creds = new BrowserCredentialStore();
		expect(await creds.lookup('OPENAI_API_KEY')).toBeUndefined();
		expect(await creds.has('OPENAI_API_KEY')).toBe(false);
		await expect(creds.set('OPENAI_API_KEY', 'sk-secret')).rejects.toThrow(/not accepted/i);
	});

	it('lists browser STT model presets and rejects transcription in Node', async () => {
		const stt = new BrowserSttClient();
		expect(await stt.listModels()).toEqual(BROWSER_STT_MODEL_PRESETS);
		await expect(stt.transcribe(new Float32Array([0.1]))).rejects.toThrow();
	});
});

describe('ensureDefaultBrowserIntegration', () => {
	it('seeds and selects a default in-browser integration when none exists', async () => {
		const fs = new IndexedDbFileSystem('prepbench', 'test-default-int-db', createFakeIdbFactory());
		const settings = new IndexedDbSettingsStore(fs);
		const config = new AppConfigStore(settings, new BrowserCredentialStore());

		const seeded = await ensureDefaultBrowserIntegration(config);
		expect(seeded.selected_integration).toBe('in-browser');
		expect(seeded.integrations.ollama).toBeUndefined();
		expect(seeded.integrations['in-browser']).toMatchObject({
			backend: 'in-browser',
			base_url: '',
			api_key_ref: '',
		});
		expect(seeded.integrations['in-browser']?.model).toBeTruthy();

		// Calling again preserves any custom model on the existing in-browser integration
		await config.save({
			...seeded,
			integrations: {
				'in-browser': {
					...seeded.integrations['in-browser']!,
					model: 'onnx-community/Qwen2.5-1.5B-Instruct',
				},
			},
		});
		const second = await ensureDefaultBrowserIntegration(config);
		expect(second.integrations['in-browser']?.model).toBe(
			'onnx-community/Qwen2.5-1.5B-Instruct',
		);
	});
});
