import express, { type ErrorRequestHandler, type Express, type RequestHandler } from 'express';
import { z } from 'zod';
import { AppError, formatZodIssues, type ErrorKind } from '../core/utils/errors.js';
import { signJwt, verifyJwt, verifyServerKey } from './jwt.js';
import { assertValidStoreId, SyncBlobStore } from './sync-store.js';

export interface SyncAppOptions {
	syncStore: SyncBlobStore;
	serverKey: string;
	jwtSecret: string;
	jwtTtlSeconds?: number;
}

const loginBodySchema = z.object({
	apiKey: z.string().min(1),
	deviceName: z.string().min(1).max(64).optional(),
});

const syncPullBodySchema = z.object({
	blobIds: z.array(z.string().min(1)).max(1000),
});

const syncPushChangeSchema = z.object({
	blobId: z.string().min(1),
	ciphertext: z.string().nullable(),
	expectedHash: z.string().nullable().optional(),
	deleted: z.boolean().optional(),
	deviceId: z.string().min(1).max(128),
});

const syncPushBodySchema = z.object({
	changes: z.array(syncPushChangeSchema).max(500),
});

function parseBody<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
	const result = schema.safeParse(input);
	if (!result.success) {
		throw new AppError(`Invalid request: ${formatZodIssues(result.error)}`, 'invalid');
	}
	return result.data;
}

const HTTP_STATUS: Record<ErrorKind, number> = {
	invalid: 400,
	not_found: 404,
	conflict: 409,
	failed: 422,
};

const handleError: ErrorRequestHandler = (err, _req, res, _next) => {
	if (err instanceof AppError) {
		res.status(HTTP_STATUS[err.kind]).json({ error: err.message });
		return;
	}
	if (
		typeof err === 'object' &&
		err !== null &&
		'type' in err &&
		err.type === 'entity.parse.failed'
	) {
		res.status(400).json({ error: 'Request body is not valid JSON.' });
		return;
	}
	console.error(err);
	res.status(500).json({ error: 'Internal server error.' });
};

function requireJwt(jwtSecret: string): RequestHandler {
	return (req, res, next) => {
		const header = req.get('authorization') ?? '';
		const token = header.startsWith('Bearer ') ? header.slice('Bearer '.length).trim() : '';
		if (!token) {
			res.status(401).set('WWW-Authenticate', 'Bearer').json({ error: 'Unauthorized' });
			return;
		}
		const payload = verifyJwt(token, jwtSecret);
		if (!payload) {
			res.status(401).set('WWW-Authenticate', 'Bearer').json({ error: 'Invalid or expired token' });
			return;
		}
		next();
	};
}

/**
 * Builds a minimal, zero-knowledge Express app for E2EE blob synchronization.
 */
export function createSyncApp(options: SyncAppOptions): Express {
	const {
		syncStore,
		serverKey,
		jwtSecret,
		jwtTtlSeconds = 60 * 60 * 24 * 7,
	} = options;
	const app = express();

	app.use((req, res, next) => {
		const origin = req.get('origin');
		if (origin) {
			res.set('Access-Control-Allow-Origin', origin);
			res.set('Vary', 'Origin');
		} else {
			res.set('Access-Control-Allow-Origin', '*');
		}
		res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
		res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
		if (req.method === 'OPTIONS') {
			res.status(204).end();
			return;
		}
		next();
	});

	app.use(express.json({ limit: '5mb' }));

	app.get('/health', (_req, res) => {
		res.json({ ok: true });
	});

	app.post('/auth/token', (req, res) => {
		const { apiKey, deviceName } = parseBody(loginBodySchema, req.body);
		if (!verifyServerKey(apiKey, serverKey)) {
			res.status(401).json({ error: 'Invalid server key.' });
			return;
		}
		const token = signJwt(
			deviceName ?? 'device',
			jwtSecret,
			jwtTtlSeconds,
		);
		res.json({ token, expiresIn: jwtTtlSeconds });
	});

	const auth = requireJwt(jwtSecret);

	app.get('/workspaces/:wid/sync/manifest', auth, async (req, res) => {
		const storeId = String(req.params.wid);
		assertValidStoreId(storeId);
		const manifest = await syncStore.getManifest(storeId);
		res.json({ manifest });
	});

	app.post('/workspaces/:wid/sync/pull', auth, async (req, res) => {
		const storeId = String(req.params.wid);
		assertValidStoreId(storeId);
		const { blobIds } = parseBody(syncPullBodySchema, req.body);
		const blobs = await syncStore.pullBlobs(storeId, blobIds);
		res.json({ blobs });
	});

	app.post('/workspaces/:wid/sync/push', auth, async (req, res) => {
		const storeId = String(req.params.wid);
		assertValidStoreId(storeId);
		const { changes } = parseBody(syncPushBodySchema, req.body);
		const result = await syncStore.pushChanges(storeId, changes);
		res.json(result);
	});

	app.use(handleError);
	return app;
}
