import type { FileSystemInterface } from '../core/ports.js';
import { sha256Hex } from '../core/sync/crypto.js';
import type {
	SyncManifest,
	SyncManifestEntry,
	SyncPullBlob,
	SyncPushChange,
	SyncPushConflict,
	SyncPushResponse,
} from '../core/sync/types.js';
import { AppError } from '../core/utils/errors.js';

const VALID_STORE_ID = /^[a-zA-Z0-9_-]{1,64}$/;
const VALID_BLOB_ID = /^[a-f0-9]{16,128}$/;

export function assertValidStoreId(storeId: string): void {
	if (!VALID_STORE_ID.test(storeId)) {
		throw new AppError(`Invalid sync store id "${storeId}".`, 'invalid');
	}
}

export function assertValidBlobId(blobId: string): void {
	if (!VALID_BLOB_ID.test(blobId)) {
		throw new AppError(`Invalid sync blobId "${blobId}".`, 'invalid');
	}
}

/**
 * Zero-knowledge encrypted blob & manifest store for `sync-server`.
 * Uses `FileSystemInterface` with POSIX-style keys under `<storeId>/_sync/blobs/<blobId>.enc`
 * and `<storeId>/_sync/manifest.json` so storage is decoupled from Node.
 */
export class SyncBlobStore {
	constructor(private readonly fs: FileSystemInterface) {}

	private syncDir(storeId: string): string {
		assertValidStoreId(storeId);
		return `${storeId}/_sync`;
	}

	private blobsDir(storeId: string): string {
		return `${this.syncDir(storeId)}/blobs`;
	}

	private manifestKey(storeId: string): string {
		return `${this.syncDir(storeId)}/manifest.json`;
	}

	private blobKey(storeId: string, blobId: string): string {
		assertValidBlobId(blobId);
		return `${this.blobsDir(storeId)}/${blobId}.enc`;
	}

	private async ensureSyncDirs(storeId: string): Promise<void> {
		await this.fs.ensureDirectory(this.blobsDir(storeId));
	}

	async getManifest(storeId: string): Promise<SyncManifest> {
		assertValidStoreId(storeId);
		const raw = await this.fs.readTextIfExists(this.manifestKey(storeId));
		if (raw === null) {
			return {};
		}
		const parsed = JSON.parse(raw) as unknown;
		if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
			return {};
		}
		return parsed as SyncManifest;
	}

	private async saveManifest(storeId: string, manifest: SyncManifest): Promise<void> {
		await this.ensureSyncDirs(storeId);
		await this.fs.writeText(this.manifestKey(storeId), JSON.stringify(manifest, null, 2));
	}

	async pullBlobs(storeId: string, blobIds: string[]): Promise<Record<string, SyncPullBlob>> {
		const manifest = await this.getManifest(storeId);
		const blobs: Record<string, SyncPullBlob> = {};

		for (const blobId of blobIds) {
			assertValidBlobId(blobId);
			const meta = manifest[blobId];
			if (!meta) {
				continue;
			}
			if (meta.deleted) {
				blobs[blobId] = { ciphertext: null, meta };
				continue;
			}
			const ciphertext = await this.fs.readTextIfExists(this.blobKey(storeId, blobId));
			if (ciphertext !== null) {
				blobs[blobId] = { ciphertext, meta };
			}
		}

		return blobs;
	}

	async pushChanges(storeId: string, changes: SyncPushChange[]): Promise<SyncPushResponse> {
		await this.ensureSyncDirs(storeId);
		const manifest = await this.getManifest(storeId);
		const applied: Record<string, SyncManifestEntry> = {};
		const conflicts: SyncPushConflict[] = [];

		for (const change of changes) {
			assertValidBlobId(change.blobId);
			const existing = manifest[change.blobId];
			const currentHash = existing?.hash ?? null;

			if (change.expectedHash !== undefined && change.expectedHash !== currentHash) {
				if (existing) {
					conflicts.push({ blobId: change.blobId, serverMeta: existing });
					continue;
				}
			}

			const now = Date.now();
			const entry: SyncManifestEntry = change.deleted
				? {
						hash: '',
						updatedAt: now,
						deviceId: change.deviceId,
						deleted: true,
					}
				: {
						hash: await sha256Hex(change.ciphertext ?? ''),
						updatedAt: now,
						deviceId: change.deviceId,
					};

			if (change.deleted) {
				await this.fs.removePath(this.blobKey(storeId, change.blobId));
			} else {
				if (change.ciphertext === null) {
					throw new AppError(
						`Ciphertext is required for non-deleted blob "${change.blobId}".`,
						'invalid',
					);
				}
				await this.fs.writeText(this.blobKey(storeId, change.blobId), change.ciphertext);
			}

			manifest[change.blobId] = entry;
			applied[change.blobId] = entry;
		}

		if (Object.keys(applied).length > 0) {
			await this.saveManifest(storeId, manifest);
		}

		return { applied, conflicts };
	}
}
