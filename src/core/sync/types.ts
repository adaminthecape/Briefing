export interface SyncManifestEntry {
	/** SHA-256 hex digest of the encrypted payload (or empty string when deleted). */
	hash: string;
	/** Server-assigned timestamp (ms since epoch) of the latest accepted change. */
	updatedAt: number;
	/** Identifier of the device that wrote this revision. */
	deviceId: string;
	/** True when this blob represents a tombstone deletion. */
	deleted?: boolean;
}

export type SyncManifest = Record<string, SyncManifestEntry>;

export interface SyncPullRequest {
	blobIds: string[];
}

export interface SyncPullBlob {
	ciphertext: string | null;
	meta: SyncManifestEntry;
}

export interface SyncPullResponse {
	blobs: Record<string, SyncPullBlob>;
}

export interface SyncPushChange {
	blobId: string;
	ciphertext: string | null;
	expectedHash?: string | null;
	deleted?: boolean;
	deviceId: string;
}

export interface SyncPushRequest {
	changes: SyncPushChange[];
}

export interface SyncPushConflict {
	blobId: string;
	serverMeta: SyncManifestEntry;
}

export interface SyncPushResponse {
	applied: Record<string, SyncManifestEntry>;
	conflicts: SyncPushConflict[];
}
