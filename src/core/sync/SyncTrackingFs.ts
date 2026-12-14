import type { DirEntry, FileSystemInterface } from '../ports.js';
import { parseJson } from '../utils/json.js';
import { canonicalizeSyncKey, deriveBlobId, type SyncKeyBundle } from './crypto.js';

export interface SyncJournalEntry {
	blobId: string;
	key: string;
	dirty: boolean;
	deleted?: boolean;
	syncedHash?: string;
	updatedAt?: number;
}

export type SyncJournalState = Record<string, SyncJournalEntry>;

export const SYNC_JOURNAL_KEY = '.sync-journal.json';

function isSyncableKey(rawKey: string): boolean {
	const key = canonicalizeSyncKey(rawKey);
	return key.length > 0 && key !== SYNC_JOURNAL_KEY;
}

/**
 * Persists per-root sync state (`dirty` flags, deletions, and `syncedHash` baselines)
 * inside a `FileSystemInterface` store.
 */
export class SyncJournal {
	private state: SyncJournalState = {};
	private loaded = false;

	constructor(
		private readonly fs: FileSystemInterface,
		private readonly keyBundle: SyncKeyBundle,
	) {}

	async load(): Promise<SyncJournalState> {
		const raw = await this.fs.readTextIfExists(SYNC_JOURNAL_KEY);
		if (raw !== null) {
			const parsed = parseJson<SyncJournalState>(raw, 'Sync journal');
			this.state = typeof parsed === 'object' && parsed !== null ? parsed : {};
		} else {
			this.state = {};
		}
		this.loaded = true;
		return this.state;
	}

	async save(): Promise<void> {
		await this.fs.writeText(SYNC_JOURNAL_KEY, JSON.stringify(this.state, null, 2));
	}

	private async ensureLoaded(): Promise<void> {
		if (!this.loaded) {
			await this.load();
		}
	}

	entries(): SyncJournalEntry[] {
		return Object.values(this.state);
	}

	getEntry(blobId: string): SyncJournalEntry | undefined {
		return this.state[blobId];
	}

	async markDirty(rawKey: string): Promise<void> {
		if (!isSyncableKey(rawKey)) return;
		await this.ensureLoaded();
		const key = canonicalizeSyncKey(rawKey);
		const blobId = await deriveBlobId(this.keyBundle, key);
		const prev = this.state[blobId];
		this.state[blobId] = {
			blobId,
			key,
			dirty: true,
			deleted: false,
			syncedHash: prev?.syncedHash,
			updatedAt: Date.now(),
		};
		await this.save();
	}

	async markDeleted(rawKey: string): Promise<void> {
		if (!isSyncableKey(rawKey)) return;
		await this.ensureLoaded();
		const key = canonicalizeSyncKey(rawKey);
		const blobId = await deriveBlobId(this.keyBundle, key);
		const prev = this.state[blobId];
		if (!prev?.syncedHash) {
			delete this.state[blobId];
		} else {
			this.state[blobId] = {
				blobId,
				key,
				dirty: true,
				deleted: true,
				syncedHash: prev.syncedHash,
				updatedAt: Date.now(),
			};
		}
		await this.save();
	}

	async markSynced(blobId: string, rawKey: string, syncedHash: string): Promise<void> {
		await this.ensureLoaded();
		const key = canonicalizeSyncKey(rawKey);
		this.state[blobId] = {
			blobId,
			key,
			dirty: false,
			deleted: false,
			syncedHash,
			updatedAt: Date.now(),
		};
	}

	async removeEntry(blobId: string): Promise<void> {
		await this.ensureLoaded();
		delete this.state[blobId];
	}

	/**
	 * Scans the underlying `FileSystemInterface` recursively so any files created
	 * outside `SyncTrackingFs` are registered as dirty in the journal.
	 */
	async scanLocalFiles(): Promise<void> {
		await this.ensureLoaded();
		const seenBlobIds = new Set<string>();

		const walk = async (dirKey: string): Promise<void> => {
			const items = await this.fs.listDirectory(dirKey);
			for (const entry of items) {
				const childKey = dirKey ? `${dirKey}/${entry.name}` : entry.name;
				if (entry.isDirectory) {
					await walk(childKey);
				} else if (entry.isFile && isSyncableKey(childKey)) {
					const blobId = await deriveBlobId(this.keyBundle, childKey);
					seenBlobIds.add(blobId);
					if (!this.state[blobId]) {
						this.state[blobId] = {
							blobId,
							key: childKey,
							dirty: true,
							deleted: false,
							updatedAt: Date.now(),
						};
					}
				}
			}
		};

		await walk('');

		for (const entry of Object.values(this.state)) {
			if (!entry.deleted && !seenBlobIds.has(entry.blobId)) {
				if (entry.syncedHash) {
					entry.dirty = true;
					entry.deleted = true;
					entry.updatedAt = Date.now();
				} else {
					delete this.state[entry.blobId];
				}
			}
		}

		await this.save();
	}
}

/**
 * Wraps any `FileSystemInterface` and records writes, moves, and deletions into a `SyncJournal`.
 */
export class SyncTrackingFs implements FileSystemInterface {
	constructor(
		private readonly inner: FileSystemInterface,
		private readonly journal: SyncJournal,
	) {}

	readText(key: string): Promise<string> {
		return this.inner.readText(key);
	}

	readTextIfExists(key: string): Promise<string | null> {
		return this.inner.readTextIfExists(key);
	}

	async writeText(key: string, content: string): Promise<void> {
		await this.inner.writeText(key, content);
		await this.journal.markDirty(key);
	}

	async createTextIfMissing(key: string, content: string): Promise<boolean> {
		const created = await this.inner.createTextIfMissing(key, content);
		if (created) {
			await this.journal.markDirty(key);
		}
		return created;
	}

	async appendText(key: string, content: string): Promise<void> {
		await this.inner.appendText(key, content);
		await this.journal.markDirty(key);
	}

	listDirectory(key: string): Promise<DirEntry[]> {
		return this.inner.listDirectory(key);
	}

	ensureDirectory(key: string): Promise<void> {
		return this.inner.ensureDirectory(key);
	}

	createDirectoryIfMissing(key: string): Promise<boolean> {
		return this.inner.createDirectoryIfMissing(key);
	}

	fileExists(key: string): Promise<boolean> {
		return this.inner.fileExists(key);
	}

	async moveFile(fromKey: string, toKey: string): Promise<void> {
		await this.inner.moveFile(fromKey, toKey);
		await this.journal.markDeleted(fromKey);
		await this.journal.markDirty(toKey);
	}

	async removePath(key: string): Promise<void> {
		const existed = await this.inner.fileExists(key);
		await this.inner.removePath(key);
		if (existed) {
			await this.journal.markDeleted(key);
		}
	}
}
