import { configDotenv } from 'dotenv';
import { resolve } from 'node:path';

export interface SyncServerConfig {
	host: string;
	port: number;
	syncRoot: string;
	serverKey: string;
	jwtSecret: string;
	jwtTtlSeconds: number;
}

const DEFAULT_HOST = '0.0.0.0';
const DEFAULT_PORT = 3200;
const DEFAULT_JWT_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days
const MIN_SECRET_LENGTH = 16;

configDotenv({ path: ['.env.local', '.env'], quiet: true });

/**
 * Loads sync server configuration from environment variables (`SYNC_*` or legacy `CLOUD_*`).
 */
export function loadSyncServerConfig(env: NodeJS.ProcessEnv = process.env): SyncServerConfig {
	const host = env.SYNC_SERVER_HOST?.trim() || env.CLOUD_SERVER_HOST?.trim() || DEFAULT_HOST;
	const rawPort = env.SYNC_SERVER_PORT?.trim() || env.CLOUD_SERVER_PORT?.trim();
	const port = rawPort ? Number(rawPort) : DEFAULT_PORT;
	if (!Number.isInteger(port) || port < 1 || port > 65535) {
		throw new Error(`Invalid SYNC_SERVER_PORT: ${rawPort}`);
	}

	const rawRoot = env.SYNC_ROOT?.trim() || env.CLOUD_ROOT?.trim();
	if (!rawRoot) {
		throw new Error('SYNC_ROOT must be set to the directory where encrypted sync blobs are stored.');
	}

	const serverKey = env.SYNC_SERVER_KEY ?? env.CLOUD_SERVER_KEY ?? '';
	if (serverKey.length < MIN_SECRET_LENGTH) {
		throw new Error(`SYNC_SERVER_KEY must be at least ${MIN_SECRET_LENGTH} characters.`);
	}

	const jwtSecret = env.SYNC_JWT_SECRET ?? env.CLOUD_JWT_SECRET ?? '';
	if (jwtSecret.length < MIN_SECRET_LENGTH) {
		throw new Error(`SYNC_JWT_SECRET must be at least ${MIN_SECRET_LENGTH} characters.`);
	}

	const rawTtl = env.SYNC_JWT_TTL_SECONDS?.trim() || env.CLOUD_JWT_TTL_SECONDS?.trim();
	const jwtTtlSeconds = rawTtl ? Number(rawTtl) : DEFAULT_JWT_TTL_SECONDS;
	if (!Number.isInteger(jwtTtlSeconds) || jwtTtlSeconds <= 0) {
		throw new Error(`Invalid SYNC_JWT_TTL_SECONDS: ${rawTtl}`);
	}

	return {
		host,
		port,
		syncRoot: resolve(rawRoot),
		serverKey,
		jwtSecret,
		jwtTtlSeconds,
	};
}
