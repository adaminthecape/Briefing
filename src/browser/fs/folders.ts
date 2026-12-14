import type { FolderInspector, FolderLocation } from '../../core/ports.js';

/**
 * Virtual `FolderInspector` for IndexedDB-backed browser workspaces.
 * Browser workspaces do not map to host OS directories, so virtual paths are
 * treated as existing and writable.
 */
export class IndexedDbFolderInspector implements FolderInspector {
	async nearestExisting(path: string): Promise<FolderLocation> {
		return {
			path: path || 'default',
			exists: true,
			isDirectory: true,
		};
	}

	async isWritable(_folder: string): Promise<boolean> {
		return true;
	}
}
