import { AppError, type ErrorKind } from '../utils/errors.js';
import type {
	SyncManifest,
	SyncPullResponse,
	SyncPushChange,
	SyncPushResponse,
} from './types.js';

export interface SyncClientOptions {
	baseUrl: string;
	remoteId: string;
	getToken: () => Promise<string | undefined>;
	fetchFn?: typeof fetch;
}

function normalizeBaseUrl(url: string): string {
	return url.replace(/\/+$/, '');
}

function statusToErrorKind(status: number): ErrorKind {
	if (status === 400) return 'invalid';
	if (status === 404) return 'not_found';
	if (status === 409) return 'conflict';
	return 'failed';
}

/**
 * HTTP client for `cloud-server` zero-knowledge sync endpoints.
 */
export class SyncClient {
	private readonly baseUrl: string;
	private readonly remoteId: string;
	private readonly getToken: () => Promise<string | undefined>;
	private readonly fetchFn: typeof fetch;

	constructor(options: SyncClientOptions) {
		this.baseUrl = normalizeBaseUrl(options.baseUrl);
		this.remoteId = options.remoteId;
		this.getToken = options.getToken;
		this.fetchFn = options.fetchFn ?? globalThis.fetch.bind(globalThis);
	}

	private async requestJson<T>(
		path: string,
		init?: { method?: string; body?: unknown },
	): Promise<T> {
		const token = await this.getToken();
		if (!token) {
			throw new AppError(
				`Missing authentication token for sync store "${this.remoteId}".`,
				'failed',
			);
		}

		const headers: Record<string, string> = {
			Authorization: `Bearer ${token}`,
		};
		if (init?.body !== undefined) {
			headers['Content-Type'] = 'application/json';
		}

		let res: Response;
		try {
			res = await this.fetchFn(`${this.baseUrl}${path}`, {
				method: init?.method ?? 'GET',
				headers,
				...(init?.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
			});
		} catch (err) {
			const detail = err instanceof Error ? err.message : String(err);
			throw new AppError(`Sync server request failed: ${detail}`, 'failed');
		}

		if (!res.ok) {
			let message = `Sync server returned HTTP ${res.status}`;
			try {
				const errBody = (await res.json()) as { error?: string };
				if (errBody?.error) {
					message = errBody.error;
				}
			} catch {
				// Ignore non-JSON error bodies
			}
			throw new AppError(message, statusToErrorKind(res.status));
		}

		return (await res.json()) as T;
	}

	async getManifest(): Promise<SyncManifest> {
		const id = encodeURIComponent(this.remoteId);
		const res = await this.requestJson<{ manifest: SyncManifest }>(`/workspaces/${id}/sync/manifest`);
		return res.manifest;
	}

	async pullBlobs(blobIds: string[]): Promise<SyncPullResponse['blobs']> {
		if (blobIds.length === 0) return {};
		const id = encodeURIComponent(this.remoteId);
		const res = await this.requestJson<SyncPullResponse>(`/workspaces/${id}/sync/pull`, {
			method: 'POST',
			body: { blobIds },
		});
		return res.blobs;
	}

	async pushChanges(changes: SyncPushChange[]): Promise<SyncPushResponse> {
		if (changes.length === 0) return { applied: {}, conflicts: [] };
		const id = encodeURIComponent(this.remoteId);
		return this.requestJson<SyncPushResponse>(`/workspaces/${id}/sync/push`, {
			method: 'POST',
			body: { changes },
		});
	}
}
