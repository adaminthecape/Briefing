import { describe, expect, it } from 'vitest';
import type { DirEntry, FileSystemInterface } from '../src/core/ports.js';
import {
	decryptSyncPayload,
	deriveBlobId,
	encryptSyncPayload,
	generateSyncKeyBase64,
	importSyncKey,
} from '../src/core/sync/crypto.js';
import { SyncClient } from '../src/core/sync/SyncClient.js';
import { SyncEngine } from '../src/core/sync/SyncEngine.js';
import { SyncJournal, SyncTrackingFs } from '../src/core/sync/SyncTrackingFs.js';
import type { SyncManifest, SyncManifestEntry, SyncPullBlob, SyncPushChange } from '../src/core/sync/types.js';

function createMemoryFs(): FileSystemInterface {
	const files = new Map<string, string>();
	const norm = (k: string) => k.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
	return {
		async readText(key) {
			const v = files.get(norm(key));
			if (v === undefined) throw new Error(`ENOENT: ${key}`);
			return v;
		},
		async readTextIfExists(key) {
			return files.get(norm(key)) ?? null;
		},
		async writeText(key, content) {
			files.set(norm(key), content);
		},
		async createTextIfMissing(key, content) {
			const k = norm(key);
			if (files.has(k)) return false;
			files.set(k, content);
			return true;
		},
		async appendText(key, content) {
			const k = norm(key);
			files.set(k, (files.get(k) ?? '') + content);
		},
		async listDirectory(key) {
			const prefix = norm(key);
			const prefixSlash = prefix ? `${prefix}/` : '';
			const seen = new Map<string, DirEntry>();
			for (const fileKey of files.keys()) {
				if (prefixSlash && !fileKey.startsWith(prefixSlash)) continue;
				const rest = prefixSlash ? fileKey.slice(prefixSlash.length) : fileKey;
				if (!rest) continue;
				const slash = rest.indexOf('/');
				const name = slash >= 0 ? rest.slice(0, slash) : rest;
				const isDir = slash >= 0;
				seen.set(name, { name, isDirectory: isDir, isFile: !isDir });
			}
			return Array.from(seen.values());
		},
		async ensureDirectory() {},
		async createDirectoryIfMissing() {
			return false;
		},
		async fileExists(key) {
			return files.has(norm(key));
		},
		async moveFile(fromKey, toKey) {
			const f = norm(fromKey);
			const t = norm(toKey);
			const v = files.get(f);
			if (v === undefined) throw new Error(`ENOENT: ${fromKey}`);
			files.set(t, v);
			files.delete(f);
		},
		async removePath(key) {
			const k = norm(key);
			files.delete(k);
			const prefix = `${k}/`;
			for (const fileKey of Array.from(files.keys())) {
				if (fileKey.startsWith(prefix)) files.delete(fileKey);
			}
		},
	};
}

function createMockSyncServer() {
	const blobs = new Map<string, SyncPullBlob>();
	let seq = 1;

	const fetchFn: typeof fetch = async (input, init) => {
		const url = String(input);
		if (url.endsWith('/sync/manifest')) {
			const manifest: SyncManifest = {};
			for (const [blobId, blob] of blobs.entries()) {
				manifest[blobId] = blob.meta;
			}
			return new Response(JSON.stringify({ manifest }), { status: 200 });
		}
		if (url.endsWith('/sync/pull')) {
			const body = JSON.parse(String(init?.body)) as { blobIds: string[] };
			const pulled: Record<string, SyncPullBlob> = {};
			for (const id of body.blobIds) {
				const b = blobs.get(id);
				if (b) pulled[id] = b;
			}
			return new Response(JSON.stringify({ blobs: pulled }), { status: 200 });
		}
		if (url.endsWith('/sync/push')) {
			const body = JSON.parse(String(init?.body)) as { changes: SyncPushChange[] };
			const applied: Record<string, SyncManifestEntry> = {};
			const conflicts: { blobId: string; serverMeta: SyncManifestEntry }[] = [];

			for (const change of body.changes) {
				const existing = blobs.get(change.blobId);
				const currentHash = existing?.meta.hash ?? null;
				if ((change.expectedHash ?? null) !== currentHash) {
					if (existing) {
						conflicts.push({ blobId: change.blobId, serverMeta: existing.meta });
					}
					continue;
				}
				const meta: SyncManifestEntry = {
					hash: `h-${seq++}`,
					updatedAt: Date.now(),
					deviceId: change.deviceId,
					deleted: Boolean(change.deleted),
				};
				blobs.set(change.blobId, {
					ciphertext: change.deleted ? null : change.ciphertext,
					meta,
				});
				applied[change.blobId] = meta;
			}
			return new Response(JSON.stringify({ applied, conflicts }), { status: 200 });
		}
		return new Response('Not found', { status: 404 });
	};

	return { fetchFn };
}

describe('sync crypto & FileSystemInterface SyncEngine', () => {
	it('encrypts/decrypts payloads and derives deterministic blob IDs', async () => {
		const key = generateSyncKeyBase64();
		const bundle = await importSyncKey(key);
		const ciphertext = await encryptSyncPayload(bundle, 'hello world');
		expect(ciphertext).not.toContain('hello world');
		expect(await decryptSyncPayload(bundle, ciphertext)).toBe('hello world');

		const id1 = await deriveBlobId(bundle, '/notes/todo.md');
		const id2 = await deriveBlobId(bundle, 'notes\\todo.md');
		expect(id1).toBe(id2);
		expect(id1).toHaveLength(64);
	});

	it('syncs files end-to-end between two FileSystemInterface devices', async () => {
		const keyBundle = await importSyncKey(generateSyncKeyBase64());
		const server = createMockSyncServer();

		const fsA = createMemoryFs();
		const journalA = new SyncJournal(fsA, keyBundle);
		const trackingA = new SyncTrackingFs(fsA, journalA);
		const clientA = new SyncClient({
			baseUrl: 'https://sync.local',
			remoteId: 'store-1',
			getToken: async () => 'tok',
			fetchFn: server.fetchFn,
		});
		const engineA = new SyncEngine({
			fs: fsA,
			deviceId: 'dev-a',
			keyBundle,
			journal: journalA,
			client: clientA,
		});

		await trackingA.writeText('notes/hello.md', '# Hello from A');
		const pushRes = await engineA.syncOnce();
		expect(pushRes.pushed).toBe(1);
		expect(pushRes.conflicts).toHaveLength(0);

		const fsB = createMemoryFs();
		const journalB = new SyncJournal(fsB, keyBundle);
		const clientB = new SyncClient({
			baseUrl: 'https://sync.local',
			remoteId: 'store-1',
			getToken: async () => 'tok',
			fetchFn: server.fetchFn,
		});
		const engineB = new SyncEngine({
			fs: fsB,
			deviceId: 'dev-b',
			keyBundle,
			journal: journalB,
			client: clientB,
		});

		const pullRes = await engineB.syncOnce();
		expect(pullRes.pulled).toBe(1);
		expect(await fsB.readText('notes/hello.md')).toBe('# Hello from A');
	});
});
