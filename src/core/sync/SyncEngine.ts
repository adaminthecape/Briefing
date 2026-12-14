import type { FileSystemInterface } from '../ports.js';
import { parseJson } from '../utils/json.js';
import {
	decryptSyncPayload,
	encryptSyncPayload,
	type SyncKeyBundle,
} from './crypto.js';
import type { SyncClient } from './SyncClient.js';
import type { SyncJournal } from './SyncTrackingFs.js';
import type { SyncPushChange, SyncPushConflict } from './types.js';

interface SyncEnvelope {
	key: string;
	content: string;
}

export interface SyncConflictInfo {
	blobId: string;
	key: string;
	conflictCopyKey?: string;
	reason: 'concurrent_edit' | 'push_race';
}

export interface SyncRunResult {
	pulled: number;
	pushed: number;
	deletedLocally: number;
	conflicts: SyncConflictInfo[];
}

export interface SyncEngineOptions {
	fs: FileSystemInterface;
	deviceId: string;
	keyBundle: SyncKeyBundle;
	journal: SyncJournal;
	client: SyncClient;
}

function buildConflictCopyKey(key: string): string {
	const stamp = new Date().toISOString().replace(/[:.]/g, '-');
	const lastSlash = key.lastIndexOf('/');
	const dir = lastSlash >= 0 ? key.slice(0, lastSlash + 1) : '';
	const file = lastSlash >= 0 ? key.slice(lastSlash + 1) : key;
	const dot = file.lastIndexOf('.');
	if (dot > 0) {
		return `${dir}${file.slice(0, dot)}.conflict-${stamp}${file.slice(dot)}`;
	}
	return `${dir}${file}.conflict-${stamp}`;
}

/**
 * Coordinates E2EE pull/push sync between a local `FileSystemInterface` and a `SyncClient`.
 */
export class SyncEngine {
	private readonly fs: FileSystemInterface;
	private readonly deviceId: string;
	private readonly keyBundle: SyncKeyBundle;
	private readonly journal: SyncJournal;
	private readonly client: SyncClient;

	constructor(options: SyncEngineOptions) {
		this.fs = options.fs;
		this.deviceId = options.deviceId;
		this.keyBundle = options.keyBundle;
		this.journal = options.journal;
		this.client = options.client;
	}

	async syncOnce(): Promise<SyncRunResult> {
		const result: SyncRunResult = {
			pulled: 0,
			pushed: 0,
			deletedLocally: 0,
			conflicts: [],
		};

		await this.journal.scanLocalFiles();
		const manifest = await this.client.getManifest();
		const toPullIds: string[] = [];

		for (const [blobId, remote] of Object.entries(manifest)) {
			const local = this.journal.getEntry(blobId);
			if (remote.deleted) {
				if (local && !local.deleted) {
					if (local.dirty) {
						result.conflicts.push({
							blobId,
							key: local.key,
							reason: 'concurrent_edit',
						});
					} else {
						await this.fs.removePath(local.key);
						await this.journal.removeEntry(blobId);
						result.deletedLocally++;
					}
				} else if (local?.deleted) {
					await this.journal.removeEntry(blobId);
				}
				continue;
			}

			if (!local || local.syncedHash !== remote.hash) {
				toPullIds.push(blobId);
			}
		}

		if (toPullIds.length > 0) {
			const blobs = await this.client.pullBlobs(toPullIds);
			for (const [blobId, blob] of Object.entries(blobs)) {
				if (blob.meta.deleted || blob.ciphertext === null) {
					continue;
				}
				const plaintext = await decryptSyncPayload(this.keyBundle, blob.ciphertext);
				const envelope = parseJson<SyncEnvelope>(plaintext, `Sync envelope ${blobId}`);
				const local = this.journal.getEntry(blobId);

				if (local?.dirty && !local.deleted) {
					const conflictCopyKey = buildConflictCopyKey(envelope.key);
					await this.fs.writeText(conflictCopyKey, envelope.content);
					result.conflicts.push({
						blobId,
						key: envelope.key,
						conflictCopyKey,
						reason: 'concurrent_edit',
					});
					continue;
				}

				const lastSlash = envelope.key.lastIndexOf('/');
				if (lastSlash > 0) {
					await this.fs.ensureDirectory(envelope.key.slice(0, lastSlash));
				}
				await this.fs.writeText(envelope.key, envelope.content);
				await this.journal.markSynced(blobId, envelope.key, blob.meta.hash);
				result.pulled++;
			}
		}

		const dirtyEntries = this.journal.entries().filter((e) => e.dirty);
		if (dirtyEntries.length > 0) {
			const changes: SyncPushChange[] = [];
			const keyByBlobId = new Map<string, string>();

			for (const entry of dirtyEntries) {
				keyByBlobId.set(entry.blobId, entry.key);
				if (entry.deleted) {
					changes.push({
						blobId: entry.blobId,
						ciphertext: null,
						expectedHash: entry.syncedHash ?? null,
						deleted: true,
						deviceId: this.deviceId,
					});
					continue;
				}

				const content = await this.fs.readTextIfExists(entry.key);
				if (content === null) {
					if (entry.syncedHash) {
						changes.push({
							blobId: entry.blobId,
							ciphertext: null,
							expectedHash: entry.syncedHash,
							deleted: true,
							deviceId: this.deviceId,
						});
					} else {
						await this.journal.removeEntry(entry.blobId);
					}
					continue;
				}

				const envelope: SyncEnvelope = { key: entry.key, content };
				const ciphertext = await encryptSyncPayload(
					this.keyBundle,
					JSON.stringify(envelope),
				);
				changes.push({
					blobId: entry.blobId,
					ciphertext,
					expectedHash: entry.syncedHash ?? null,
					deleted: false,
					deviceId: this.deviceId,
				});
			}

			if (changes.length > 0) {
				const pushRes = await this.client.pushChanges(changes);
				for (const [blobId, meta] of Object.entries(pushRes.applied)) {
					const key = keyByBlobId.get(blobId);
					const entry = this.journal.getEntry(blobId);
					if (entry?.deleted) {
						await this.journal.removeEntry(blobId);
					} else if (key) {
						await this.journal.markSynced(blobId, key, meta.hash);
					}
					result.pushed++;
				}
				for (const conflict of pushRes.conflicts) {
					result.conflicts.push(this.toConflictInfo(conflict, keyByBlobId));
				}
			}
		}

		await this.journal.save();
		return result;
	}

	private toConflictInfo(
		conflict: SyncPushConflict,
		keyByBlobId: Map<string, string>,
	): SyncConflictInfo {
		return {
			blobId: conflict.blobId,
			key: keyByBlobId.get(conflict.blobId) ?? conflict.blobId,
			reason: 'push_race',
		};
	}
}
