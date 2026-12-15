import { DEFAULT_BROWSER_DB_NAME, FILES_STORE, SETTINGS_STORE } from '../../../src/browser/fs/db.js';
import { terminateBrowserTtsWorker } from './browserTts.js';
import { stopSpeaking } from './tts.js';

export interface ClearLocalDataDeps {
	localStorage?: Pick<Storage, 'clear'> | null;
	sessionStorage?: Pick<Storage, 'clear'> | null;
	indexedDB?: (Pick<IDBFactory, 'deleteDatabase' | 'open'> & {
		databases?: () => Promise<Array<{ name?: string }>>;
	}) | null;
	caches?: Pick<CacheStorage, 'keys' | 'delete'> | null;
	stopMedia?: () => void;
	reload?: () => void;
}

export interface ClearLocalDataResult {
	clearedLocalStorage: boolean;
	clearedSessionStorage: boolean;
	deletedDatabases: string[];
	deletedCaches: string[];
}

function clearKnownStores(
	idb: Pick<IDBFactory, 'open'>,
	dbName: string,
): Promise<void> {
	return new Promise((resolve) => {
		try {
			const req = idb.open(dbName);
			req.onsuccess = () => {
				const db = req.result;
				const storesToClear = [FILES_STORE, SETTINGS_STORE].filter((name) =>
					db.objectStoreNames.contains(name),
				);
				if (storesToClear.length === 0) {
					db.close();
					resolve();
					return;
				}
				try {
					const tx = db.transaction(storesToClear, 'readwrite');
					for (const storeName of storesToClear) {
						tx.objectStore(storeName).clear();
					}
					tx.oncomplete = () => {
						db.close();
						resolve();
					};
					tx.onerror = () => {
						db.close();
						resolve();
					};
					tx.onabort = () => {
						db.close();
						resolve();
					};
				} catch {
					db.close();
					resolve();
				}
			};
			req.onerror = () => resolve();
			req.onblocked = () => resolve();
		} catch {
			resolve();
		}
	});
}

function deleteIndexedDb(
	idb: Pick<IDBFactory, 'deleteDatabase'>,
	dbName: string,
	timeoutMs = 1500,
): Promise<boolean> {
	return new Promise((resolve) => {
		let settled = false;
		const finish = (deleted: boolean) => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			resolve(deleted);
		};
		const timer = setTimeout(() => finish(true), timeoutMs);
		try {
			const req = idb.deleteDatabase(dbName);
			req.onsuccess = () => finish(true);
			req.onerror = () => finish(false);
			// If another open connection blocks immediate deletion, the subsequent reload will complete it
			req.onblocked = () => finish(true);
		} catch {
			finish(false);
		}
	});
}

/**
 * Removes all local browser data for this app (saved briefings, settings,
 * preferences, IndexedDB stores, and cached voice/AI model files) so the
 * device returns to its fresh initial state.
 */
export async function clearAllLocalData(
	options: { reloadAfter?: boolean; deps?: ClearLocalDataDeps } = {},
): Promise<ClearLocalDataResult> {
	const deps = options.deps ?? {};
	const local =
		deps.localStorage !== undefined
			? deps.localStorage
			: typeof window !== 'undefined'
				? window.localStorage
				: null;
	const session =
		deps.sessionStorage !== undefined
			? deps.sessionStorage
			: typeof window !== 'undefined'
				? window.sessionStorage
				: null;
	const idb =
		deps.indexedDB !== undefined
			? deps.indexedDB
			: typeof globalThis !== 'undefined'
				? (globalThis.indexedDB as ClearLocalDataDeps['indexedDB'])
				: null;
	const cacheStorage =
		deps.caches !== undefined
			? deps.caches
			: typeof globalThis !== 'undefined' && 'caches' in globalThis
				? globalThis.caches
				: null;

	if (deps.stopMedia) {
		deps.stopMedia();
	} else {
		stopSpeaking();
		terminateBrowserTtsWorker('Clearing local app data.');
	}

	let clearedLocalStorage = false;
	if (local) {
		try {
			local.clear();
			clearedLocalStorage = true;
		} catch {
			// Ignore storage errors (e.g. restricted private browsing)
		}
	}

	let clearedSessionStorage = false;
	if (session) {
		try {
			session.clear();
			clearedSessionStorage = true;
		} catch {
			// Ignore storage errors
		}
	}

	const deletedDatabases: string[] = [];
	if (idb) {
		const dbNames = new Set<string>([DEFAULT_BROWSER_DB_NAME]);
		if (typeof idb.databases === 'function') {
			try {
				const listed = await idb.databases();
				for (const entry of listed) {
					if (entry.name) {
						dbNames.add(entry.name);
					}
				}
			} catch {
				// Fallback to DEFAULT_BROWSER_DB_NAME only
			}
		}

		await clearKnownStores(idb, DEFAULT_BROWSER_DB_NAME);

		for (const name of dbNames) {
			const ok = await deleteIndexedDb(idb, name);
			if (ok) {
				deletedDatabases.push(name);
			}
		}
	}

	const deletedCaches: string[] = [];
	if (cacheStorage) {
		try {
			const keys = await cacheStorage.keys();
			for (const key of keys) {
				try {
					const removed = await cacheStorage.delete(key);
					if (removed) {
						deletedCaches.push(key);
					}
				} catch {
					// Ignore individual cache deletion failures
				}
			}
		} catch {
			// Ignore cache enumeration failures
		}
	}

	if (options.reloadAfter !== false) {
		if (deps.reload) {
			deps.reload();
		} else if (typeof window !== 'undefined' && typeof window.location?.reload === 'function') {
			window.location.reload();
		}
	}

	return {
		clearedLocalStorage,
		clearedSessionStorage,
		deletedDatabases,
		deletedCaches,
	};
}
