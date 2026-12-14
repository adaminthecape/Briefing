import { mkdtemp, rm } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AppConfigStore } from '../src/core/config/app-config.js';
import { RoutingLlmClient } from '../src/core/llm/router.js';
import { AppService } from '../src/core/service/app-service.js';
import { generateSyncKeyBase64 } from '../src/core/sync/crypto.js';
import { NodeFileSystem } from '../src/node/fs/NodeFileSystem.js';
import { NodeFolderInspector } from '../src/node/fs/NodeFolderInspector.js';
import { createSyncServer, type SyncServerInstance } from '../src/sync-server/server.js';
import { credentials, memorySettings } from './helpers.js';

describe('sync-server end-to-end with AppService', () => {
	const cleanups: Array<() => Promise<void>> = [];

	afterEach(async () => {
		while (cleanups.length > 0) {
			const fn = cleanups.pop()!;
			await fn();
		}
	});

	it('syncs encrypted files between two AppService devices through sync-server', async () => {
		const root = await mkdtemp(join(tmpdir(), 'app-sync-srv-'));
		const dirA = await mkdtemp(join(tmpdir(), 'app-sync-dev-a-'));
		const dirB = await mkdtemp(join(tmpdir(), 'app-sync-dev-b-'));

		const serverKey = 'test-server-key-123456';
		const jwtSecret = 'test-jwt-secret-123456';
		const server: SyncServerInstance = await createSyncServer({
			host: '127.0.0.1',
			port: 0,
			syncRoot: root,
			serverKey,
			jwtSecret,
			jwtTtlSeconds: 3600,
		});
		await new Promise<void>((resolve) => {
			server.httpServer.listen(0, '127.0.0.1', resolve);
		});
		cleanups.push(async () => {
			await server.close();
			await rm(root, { recursive: true, force: true });
			await rm(dirA, { recursive: true, force: true });
			await rm(dirB, { recursive: true, force: true });
		});

		const port = (server.httpServer.address() as AddressInfo).port;
		const serverUrl = `http://127.0.0.1:${port}`;
		const encryptionKey = generateSyncKeyBase64();

		const makeDevice = (dir: string, deviceId: string) => {
			const creds = credentials({
				SYNC_SERVER_KEY: serverKey,
				SYNC_ENCRYPTION_KEY: encryptionKey,
			});
			const settings = memorySettings(
				JSON.stringify({
					integrations: {},
					sync: {
						enabled: true,
						serverUrl,
						storeId: 'shared-store',
						deviceId,
						serverKeyRef: 'SYNC_SERVER_KEY',
						encryptionKeyRef: 'SYNC_ENCRYPTION_KEY',
					},
				}),
			);
			return new AppService({
				config: new AppConfigStore(settings, creds),
				credentials: creds,
				llm: new RoutingLlmClient({}),
				fs: new NodeFileSystem(dir),
				folderInspector: new NodeFolderInspector(dir),
			});
		};

		const devA = makeDevice(dirA, 'device-a');
		const devB = makeDevice(dirB, 'device-b');

		const trackedA = await devA.getTrackedFs();
		await trackedA.ensureDirectory('docs');
		await trackedA.writeText('docs/readme.md', '# Synced Content');

		const pushResult = await devA.syncNow();
		expect(pushResult.pushed).toBe(1);
		expect(pushResult.conflicts).toHaveLength(0);

		const pullResult = await devB.syncNow();
		expect(pullResult.pulled).toBe(1);
		expect(await devB.fs.readText('docs/readme.md')).toBe('# Synced Content');
	});
});
