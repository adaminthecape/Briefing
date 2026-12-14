import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { createServer, type Server as HttpServer } from 'node:http';
import { resolve } from 'node:path';
import { config as loadDotenv } from 'dotenv';
import { NodeFileSystem } from '../node/fs/NodeFileSystem.js';
import { createSyncApp } from './app.js';
import { loadSyncServerConfig, type SyncServerConfig } from './config.js';
import { SyncBlobStore } from './sync-store.js';

export interface SyncServerInstance {
	httpServer: HttpServer;
	syncStore: SyncBlobStore;
	close: () => Promise<void>;
}

/**
 * Creates and initializes the standalone zero-knowledge E2EE sync server.
 */
export async function createSyncServer(config: SyncServerConfig): Promise<SyncServerInstance> {
	await mkdir(config.syncRoot, { recursive: true });
	const fs = new NodeFileSystem(config.syncRoot);
	const syncStore = new SyncBlobStore(fs);

	const app = createSyncApp({
		syncStore,
		serverKey: config.serverKey,
		jwtSecret: config.jwtSecret,
		jwtTtlSeconds: config.jwtTtlSeconds,
	});

	const httpServer = createServer(app);

	return {
		httpServer,
		syncStore,
		close: async () => {
			await new Promise<void>((resolveClose, reject) => {
				httpServer.close((err) => (err ? reject(err) : resolveClose()));
			});
		},
	};
}

const isEntrypoint =
	process.argv[1] &&
	(process.argv[1].endsWith('sync-server/server.ts') ||
		process.argv[1].endsWith('sync-server\\server.ts') ||
		process.argv[1].endsWith('sync-server/server.js') ||
		process.argv[1].endsWith('sync-server\\server.js'));

if (isEntrypoint) {
	const envLocal = resolve(process.cwd(), '.env.local');
	if (existsSync(envLocal)) {
		loadDotenv({ path: envLocal });
	}
	loadDotenv();

	const config = loadSyncServerConfig();
	const instance = await createSyncServer(config);
	instance.httpServer.listen(config.port, config.host, () => {
		console.log(`Sync server listening on http://${config.host}:${config.port}`);
	});
}
