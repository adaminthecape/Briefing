export const DEFAULT_BROWSER_DB_NAME = 'prepbench-storage';
export const FILES_STORE = 'files';
export const SETTINGS_STORE = 'settings';
const DB_VERSION = 1;

/**
 * Opens (and upgrades if needed) the IndexedDB database used for browser storage.
 */
export function openBrowserDb(
	dbName = DEFAULT_BROWSER_DB_NAME,
	idbFactory: IDBFactory = globalThis.indexedDB,
): Promise<IDBDatabase> {
	if (!idbFactory) {
		return Promise.reject(new Error('IndexedDB is not available in this environment.'));
	}

	return new Promise((resolve, reject) => {
		const request = idbFactory.open(dbName, DB_VERSION);

		request.onupgradeneeded = () => {
			const db = request.result;
			if (!db.objectStoreNames.contains(FILES_STORE)) {
				db.createObjectStore(FILES_STORE, { keyPath: 'path' });
			}
			if (!db.objectStoreNames.contains(SETTINGS_STORE)) {
				db.createObjectStore(SETTINGS_STORE, { keyPath: 'id' });
			}
		};

		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB.'));
	});
}

/** Wraps an `IDBRequest` in a Promise. */
export function idbRequest<T>(req: IDBRequest<T>): Promise<T> {
	return new Promise((resolve, reject) => {
		req.onsuccess = () => resolve(req.result);
		req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed.'));
	});
}

/** Waits for an `IDBTransaction` to complete or abort/error. */
export function idbTransactionDone(tx: IDBTransaction): Promise<void> {
	return new Promise((resolve, reject) => {
		tx.oncomplete = () => resolve();
		tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed.'));
		tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted.'));
	});
}
