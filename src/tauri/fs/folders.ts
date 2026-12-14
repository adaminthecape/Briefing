import { dirname, join, resolve } from '@tauri-apps/api/path';
import { exists, remove, stat, writeTextFile } from '@tauri-apps/plugin-fs';
import type {
	FolderInspector,
	FolderLocation,
} from '../../core/ports.js';

/** Resolves workspace paths against the app root folder. Absolute paths are kept. */
async function resolveFromAppRoot(appRoot: string, path: string): Promise<string> {
	return resolve(appRoot, path);
}

export class TauriFolderInspector implements FolderInspector {
	constructor(private readonly appRoot: string) {}

	async nearestExisting(path: string): Promise<FolderLocation> {
		let current = await resolveFromAppRoot(this.appRoot, path);
		let isExactTarget = true;
		for (;;) {
			if (await exists(current)) {
				const info = await stat(current);
				return { path: current, exists: isExactTarget, isDirectory: info.isDirectory };
			}
			const parent = await dirname(current);
			if (parent === current) {
				return { path: current, exists: false, isDirectory: false };
			}
			current = parent;
			isExactTarget = false;
		}
	}

	/**
	 * Proves the folder is writable by creating and removing a probe file. Tauri's access check
	 * does not reliably reflect folder permissions on Windows.
	 */
	async isWritable(folder: string): Promise<boolean> {
		const target = await resolveFromAppRoot(this.appRoot, folder);
		const probe = await join(target, `.write-probe-${crypto.randomUUID()}`);
		try {
			await writeTextFile(probe, '', { createNew: true });
		} catch {
			return false;
		}
		try {
			await remove(probe);
		} catch {
			// Best-effort cleanup; write succeeded.
		}
		return true;
	}
}
