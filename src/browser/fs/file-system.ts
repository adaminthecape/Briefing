import type { DirEntry, FileSystemInterface } from '../../core/ports.js';
import { PipelineError } from '../../core/utils/errors.js';
import {
	DEFAULT_BROWSER_DB_NAME,
	FILES_STORE,
	idbRequest,
	idbTransactionDone,
	openBrowserDb,
} from './db.js';

interface FileRecord {
	path: string;
	type: 'file' | 'dir';
	content?: string;
	updatedAt: number;
}

function normalizeSegments(raw: string): string[] {
	const parts = raw.replace(/\\/g, '/').split('/').filter(Boolean);
	const resolved: string[] = [];
	for (const part of parts) {
		if (part === '.') {
			continue;
		}
		if (part === '..') {
			if (resolved.length === 0) {
				throw new PipelineError(`Path escapes the workspace: ${raw}`, 'invalid');
			}
			resolved.pop();
			continue;
		}
		resolved.push(part);
	}
	return resolved;
}

function parentPathOf(path: string): string {
	const idx = path.lastIndexOf('/');
	return idx === -1 ? '' : path.slice(0, idx);
}

/**
 * IndexedDB-backed implementation of `FileSystemInterface` for plain browser runtimes.
 */
export class IndexedDbFileSystem implements FileSystemInterface {
	private readonly rootSegments: string[];
	private dbPromise: Promise<IDBDatabase> | null = null;

	constructor(
		root = 'prepbench',
		private readonly dbName = DEFAULT_BROWSER_DB_NAME,
		private readonly idbFactory: IDBFactory = globalThis.indexedDB,
	) {
		if (!root) {
			throw new Error('Workspace base directory must be specified.');
		}
		this.rootSegments = normalizeSegments(root);
	}

	private getDb(): Promise<IDBDatabase> {
		if (!this.dbPromise) {
			this.dbPromise = openBrowserDb(this.dbName, this.idbFactory);
		}
		return this.dbPromise;
	}

	private resolveKey(key: string): string {
		const normalizedRoot = this.rootSegments.join('/');
		if (!key) {
			return normalizedRoot;
		}
		const keySegments = normalizeSegments(key);
		if (key.startsWith('/')) {
			// Treat absolute-style virtual keys as rooted directly if they already include root,
			// otherwise place them under the virtual root.
			const joined = keySegments.join('/');
			if (joined === normalizedRoot || joined.startsWith(`${normalizedRoot}/`)) {
				return joined;
			}
			return joined ? `${normalizedRoot}/${joined}` : normalizedRoot;
		}
		// Validate that relative key doesn't escape root
		const combined = [...this.rootSegments];
		for (const part of key.replace(/\\/g, '/').split('/').filter(Boolean)) {
			if (part === '.') {
				continue;
			}
			if (part === '..') {
				if (combined.length <= this.rootSegments.length) {
					throw new PipelineError(`Path escapes the workspace: ${key}`, 'invalid');
				}
				combined.pop();
				continue;
			}
			combined.push(part);
		}
		return combined.join('/');
	}

	private ensureAncestorDirs(store: IDBObjectStore, fullPath: string, now: number): void {
		const parts = fullPath.split('/').filter(Boolean);
		for (let i = 1; i < parts.length; i++) {
			const dirPath = parts.slice(0, i).join('/');
			store.put({
				path: dirPath,
				type: 'dir',
				updatedAt: now,
			} satisfies FileRecord);
		}
	}

	async readText(key: string): Promise<string> {
		const record = await this.getRecord(this.resolveKey(key));
		if (!record || record.type !== 'file') {
			throw new PipelineError(`File not found: ${key}`, 'not_found');
		}
		return record.content ?? '';
	}

	async readTextIfExists(key: string): Promise<string | null> {
		const record = await this.getRecord(this.resolveKey(key));
		if (!record || record.type !== 'file') {
			return null;
		}
		return record.content ?? '';
	}

	async writeText(key: string, content: string): Promise<void> {
		const target = this.resolveKey(key);
		const db = await this.getDb();
		const tx = db.transaction(FILES_STORE, 'readwrite');
		const store = tx.objectStore(FILES_STORE);
		const now = Date.now();
		this.ensureAncestorDirs(store, target, now);
		store.put({
			path: target,
			type: 'file',
			content,
			updatedAt: now,
		} satisfies FileRecord);
		await idbTransactionDone(tx);
	}

	async createTextIfMissing(key: string, content: string): Promise<boolean> {
		const target = this.resolveKey(key);
		const db = await this.getDb();
		const tx = db.transaction(FILES_STORE, 'readwrite');
		const store = tx.objectStore(FILES_STORE);
		const existing = await idbRequest<FileRecord | undefined>(store.get(target));
		if (existing) {
			await idbTransactionDone(tx);
			return false;
		}
		const now = Date.now();
		this.ensureAncestorDirs(store, target, now);
		store.put({
			path: target,
			type: 'file',
			content,
			updatedAt: now,
		} satisfies FileRecord);
		await idbTransactionDone(tx);
		return true;
	}

	async appendText(key: string, content: string): Promise<void> {
		const target = this.resolveKey(key);
		const db = await this.getDb();
		const tx = db.transaction(FILES_STORE, 'readwrite');
		const store = tx.objectStore(FILES_STORE);
		const existing = await idbRequest<FileRecord | undefined>(store.get(target));
		const now = Date.now();
		this.ensureAncestorDirs(store, target, now);
		const nextContent =
			existing && existing.type === 'file' ? `${existing.content ?? ''}${content}` : content;
		store.put({
			path: target,
			type: 'file',
			content: nextContent,
			updatedAt: now,
		} satisfies FileRecord);
		await idbTransactionDone(tx);
	}

	async listDirectory(key: string): Promise<DirEntry[]> {
		const target = this.resolveKey(key);
		const db = await this.getDb();
		const tx = db.transaction(FILES_STORE, 'readonly');
		const store = tx.objectStore(FILES_STORE);
		const prefix = `${target}/`;
		const range = IDBKeyRange.bound(prefix, `${prefix}\uffff`, false, true);
		const records = await idbRequest<FileRecord[]>(store.getAll(range));

		const entries: DirEntry[] = [];
		for (const rec of records) {
			const rest = rec.path.slice(prefix.length);
			if (!rest || rest.includes('/')) {
				continue;
			}
			entries.push({
				name: rest,
				isFile: rec.type === 'file',
				isDirectory: rec.type === 'dir',
			});
		}
		return entries;
	}

	async ensureDirectory(key: string): Promise<void> {
		const target = this.resolveKey(key);
		const db = await this.getDb();
		const tx = db.transaction(FILES_STORE, 'readwrite');
		const store = tx.objectStore(FILES_STORE);
		const now = Date.now();
		this.ensureAncestorDirs(store, target, now);
		store.put({
			path: target,
			type: 'dir',
			updatedAt: now,
		} satisfies FileRecord);
		await idbTransactionDone(tx);
	}

	async createDirectoryIfMissing(key: string): Promise<boolean> {
		const target = this.resolveKey(key);
		const db = await this.getDb();
		const tx = db.transaction(FILES_STORE, 'readwrite');
		const store = tx.objectStore(FILES_STORE);
		const existing = await idbRequest<FileRecord | undefined>(store.get(target));
		if (existing) {
			await idbTransactionDone(tx);
			return false;
		}
		const now = Date.now();
		const parent = parentPathOf(target);
		if (parent) {
			this.ensureAncestorDirs(store, target, now);
		}
		store.put({
			path: target,
			type: 'dir',
			updatedAt: now,
		} satisfies FileRecord);
		await idbTransactionDone(tx);
		return true;
	}

	async fileExists(key: string): Promise<boolean> {
		const record = await this.getRecord(this.resolveKey(key));
		return record !== undefined;
	}

	async moveFile(fromKey: string, toKey: string): Promise<void> {
		const fromTarget = this.resolveKey(fromKey);
		const toTarget = this.resolveKey(toKey);
		if (fromTarget === toTarget) {
			return;
		}
		const db = await this.getDb();
		const tx = db.transaction(FILES_STORE, 'readwrite');
		const store = tx.objectStore(FILES_STORE);
		const source = await idbRequest<FileRecord | undefined>(store.get(fromTarget));
		if (!source) {
			throw new PipelineError(`Source path not found: ${fromKey}`, 'not_found');
		}
		const now = Date.now();
		this.ensureAncestorDirs(store, toTarget, now);
		store.put({
			...source,
			path: toTarget,
			updatedAt: now,
		} satisfies FileRecord);
		store.delete(fromTarget);
		await idbTransactionDone(tx);
	}

	async removePath(key: string): Promise<void> {
		const target = this.resolveKey(key);
		const db = await this.getDb();
		const tx = db.transaction(FILES_STORE, 'readwrite');
		const store = tx.objectStore(FILES_STORE);
		store.delete(target);
		const prefix = `${target}/`;
		const range = IDBKeyRange.bound(prefix, `${prefix}\uffff`, false, true);
		const keys = await idbRequest<IDBValidKey[]>(store.getAllKeys(range));
		for (const childKey of keys) {
			store.delete(childKey);
		}
		await idbTransactionDone(tx);
	}

	private async getRecord(target: string): Promise<FileRecord | undefined> {
		const db = await this.getDb();
		const tx = db.transaction(FILES_STORE, 'readonly');
		const store = tx.objectStore(FILES_STORE);
		return idbRequest<FileRecord | undefined>(store.get(target));
	}
}
