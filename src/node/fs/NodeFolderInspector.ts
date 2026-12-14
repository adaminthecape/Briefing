import { lstat, open, unlink } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import type {
	FolderInspector,
	FolderLocation,
} from '../../core/ports.js';

/** Resolves workspace paths against the agent-pipeline folder. Absolute paths are kept. */
function resolveFromAppRoot(appRoot: string, path: string): string {
	return resolve(appRoot, path);
}

export class NodeFolderInspector implements FolderInspector {
	constructor(private readonly appRoot: string) { }

	async nearestExisting(path: string): Promise<FolderLocation> {
		let current = resolveFromAppRoot(this.appRoot, path);
		let exists = true;
		for (; ;) {
			try {
				const stats = await lstat(current);
				return { path: current, exists, isDirectory: stats.isDirectory() };
			} catch (err) {
				const code = (err as NodeJS.ErrnoException).code;
				if (code !== 'ENOENT' && code !== 'ENOTDIR') throw err;
			}
			current = dirname(current);
			exists = false;
		}
	}

	/**
	 * Proves the folder is writable by creating and removing a probe file. Node's access check
	 * does not reliably reflect folder permissions on Windows.
	 */
	async isWritable(folder: string): Promise<boolean> {
		const probe = join(folder, `.agent-pipeline-write-probe-${randomUUID()}`);
		try {
			(await open(probe, 'wx')).close();
		} catch {
			return false;
		}
		await unlink(probe);
		return true;
	}
}
