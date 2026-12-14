import {
	access,
	appendFile,
	mkdir,
	readFile,
	readdir,
	rename,
	rm,
	writeFile,
} from 'node:fs/promises';
import { isAbsolute, resolve, sep } from 'node:path';
import { errorCode, PipelineError } from '../../core/utils/errors.js';
import type { DirEntry, FileSystemInterface } from '../../core/ports.js';

// Windows can briefly lock a file while an editor or indexer has it open.
const RETRYABLE_RENAME_CODES = new Set(['EPERM', 'EBUSY']);
const MAX_RENAME_RETRIES = 3;
const RENAME_RETRY_DELAY_MS = 100;

/** A FileSystem rooted at one folder on disk. Keys are resolved under the root. */
export class NodeFileSystem implements FileSystemInterface {
	private readonly root: string;

	constructor(root: string) {
		if (!root) {
			throw new Error('Workspace base directory must be specified.');
		}
		this.root = resolve(root);
	}

	async ensureDirectory(key: string): Promise<void> {
		await mkdir(this.resolveKey(key), { recursive: true });
	}

	async createDirectoryIfMissing(key: string): Promise<boolean> {
		try {
			await mkdir(this.resolveKey(key));
			return true;
		} catch (err) {
			if (errorCode(err) === 'EEXIST') {
				return false;
			}
			throw err;
		}
	}

	async fileExists(key: string): Promise<boolean> {
		try {
			await access(this.resolveKey(key));
			return true;
		} catch (err) {
			if (errorCode(err) === 'ENOENT') {
				return false;
			}
			throw err;
		}
	}

	async readText(key: string): Promise<string> {
		return readFile(this.resolveKey(key), 'utf8');
	}

	async readTextIfExists(key: string): Promise<string | null> {
		try {
			return await readFile(this.resolveKey(key), 'utf8');
		} catch (err) {
			if (errorCode(err) === 'ENOENT') {
				return null;
			}
			throw err;
		}
	}

	async listDirectory(key: string): Promise<DirEntry[]> {
		try {
			const entries = await readdir(this.resolveKey(key), { withFileTypes: true });
			return entries.map((entry) => ({
				name: entry.name,
				isFile: entry.isFile(),
				isDirectory: entry.isDirectory(),
			}));
		} catch (err) {
			if (errorCode(err) === 'ENOENT') {
				return [];
			}
			throw err;
		}
	}

	async writeText(key: string, content: string): Promise<void> {
		await writeFile(this.resolveKey(key), content, 'utf8');
	}

	async createTextIfMissing(key: string, content: string): Promise<boolean> {
		try {
			await writeFile(this.resolveKey(key), content, { encoding: 'utf8', flag: 'wx' });
			return true;
		} catch (err) {
			if (errorCode(err) === 'EEXIST') {
				return false;
			}
			throw err;
		}
	}

	async appendText(key: string, content: string): Promise<void> {
		await appendFile(this.resolveKey(key), content, 'utf8');
	}

	async moveFile(fromKey: string, toKey: string): Promise<void> {
		const from = this.resolveKey(fromKey);
		const to = this.resolveKey(toKey);
		for (let attempt = 0; ; attempt++) {
			try {
				await rename(from, to);
				return;
			} catch (err) {
				const code = errorCode(err);
				if (
					code === undefined ||
					!RETRYABLE_RENAME_CODES.has(code) ||
					attempt >= MAX_RENAME_RETRIES
				) {
					throw err;
				}
				await new Promise((done) => setTimeout(done, RENAME_RETRY_DELAY_MS));
			}
		}
	}

	async removePath(key: string): Promise<void> {
		await rm(this.resolveKey(key), { recursive: true, force: true });
	}

	/**
	 * Maps a key to a path on disk. Relative keys are resolved under the root and must not leave it.
	 * Absolute keys (e.g. a workspace's full `path` from app settings) are used as-is.
	 */
	private resolveKey(key: string): string {
		if (isAbsolute(key)) {
			return resolve(key);
		}
		const target = resolve(this.root, ...key.split('/').filter(Boolean));
		if (target !== this.root && !target.startsWith(this.root + sep)) {
			throw new PipelineError(`Path escapes the workspace: ${key}`, 'invalid');
		}
		return target;
	}
}
