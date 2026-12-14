import { dirname, isAbsolute, resolve, sep } from '@tauri-apps/api/path';
import {
	readTextFile,
	writeTextFile,
	exists,
	mkdir,
	readDir,
	rename,
	remove,
} from '@tauri-apps/plugin-fs';
import { AppError } from '../../core/utils/errors.js';
import type { FileSystemInterface } from '../../core/ports.js';

// Matching your interface's expected return type for directory listings
export interface DirEntry {
	name: string;
	isDirectory: boolean;
	isFile: boolean;
	isSymlink: boolean;
}

export class TauriFileSystem implements FileSystemInterface {
	private readonly root: string;
	private resolvedRoot: string | undefined;

	constructor(root: string) {
		if (!root) {
			throw new Error('Workspace base directory must be specified.');
		}
		this.root = root;
	}

	async readText(key: string): Promise<string> {
		// readTextFile naturally throws if the file does not exist
		return await readTextFile(await this.resolveKey(key));
	}

	async readTextIfExists(key: string): Promise<string | null> {
		const target = await this.resolveKey(key);
		const fileExists = await exists(target);
		if (!fileExists) {
			return null;
		}
		return await readTextFile(target);
	}

	async writeText(key: string, content: string): Promise<void> {
		const target = await this.resolveKey(key);
		await mkdir(await dirname(target), { recursive: true });
		// Overwrites or creates the file automatically
		await writeTextFile(target, content);
	}

	async createTextIfMissing(key: string, content: string): Promise<boolean> {
		const target = await this.resolveKey(key);
		const fileExists = await exists(target);
		if (fileExists) {
			return false;
		}
		await mkdir(await dirname(target), { recursive: true });
		await writeTextFile(target, content);
		return true;
	}

	async appendText(key: string, content: string): Promise<void> {
		const target = await this.resolveKey(key);
		await mkdir(await dirname(target), { recursive: true });
		// Passing append options to the write operation
		await writeTextFile(target, content, { append: true });
	}

	async listDirectory(key: string): Promise<DirEntry[]> {
		const target = await this.resolveKey(key);
		const dirExists = await exists(target);
		if (!dirExists) {
			return [];
		}

		const entries = await readDir(target);
		return entries.map(entry => ({
			name: entry.name,
			isDirectory: entry.isDirectory,
			isFile: entry.isFile,
			isSymlink: entry.isSymlink
		}));
	}

	async ensureDirectory(key: string): Promise<void> {
		// recursive: true safely creates nested parents and ignores if it already exists
		await mkdir(await this.resolveKey(key), { recursive: true });
	}

	async createDirectoryIfMissing(key: string): Promise<boolean> {
		const target = await this.resolveKey(key);
		const dirExists = await exists(target);
		if (dirExists) {
			return false;
		}
		// recursive: false ensures we only create the specific single folder layer
		await mkdir(target, { recursive: false });
		return true;
	}

	async fileExists(key: string): Promise<boolean> {
		return await exists(await this.resolveKey(key));
	}

	async moveFile(fromKey: string, toKey: string): Promise<void> {
		// Native move operations replace the destination target implicitly
		await rename(await this.resolveKey(fromKey), await this.resolveKey(toKey));
	}

	async removePath(key: string): Promise<void> {
		const target = await this.resolveKey(key);
		const pathExists = await exists(target);
		if (!pathExists) {
			return; // A missing path is not an error, exit silently
		}
		// recursive: true deletes files or entire folder trees
		await remove(target, { recursive: true });
	}

	/**
	 * Maps a key to a path on disk. Relative keys are resolved under the root and must not leave it.
	 * Absolute keys (e.g. a workspace's full `path` from app settings) are used as-is.
	 */
	private async resolveKey(key: string): Promise<string> {
		if (key && await isAbsolute(key)) {
			return await resolve(key);
		}
		if (!this.resolvedRoot) {
			this.resolvedRoot = await resolve(this.root);
		}
		const target = await resolve(this.resolvedRoot, ...key.split('/').filter(Boolean));
		if (target !== this.resolvedRoot && !target.startsWith(this.resolvedRoot + sep())) {
			throw new AppError(`Path escapes the workspace: ${key}`, 'invalid');
		}
		return target;
	}
}
