import type { FileSystemInterface, SettingsStore } from '../../core/ports.js';
import { parseJson } from '../../core/utils/json.js';
import { IndexedDbFileSystem } from './file-system.js';

const SETTINGS_FILE_KEY = 'data/settings.json';

/**
 * IndexedDB-backed implementation of `SettingsStore` for browser runtimes.
 * Stores settings at `data/settings.json` on the shared `FileSystemInterface` so
 * `AppConfigStore` and `AppFileApi` always read and write the same record.
 */
export class IndexedDbSettingsStore implements SettingsStore {
	private readonly fs: FileSystemInterface;

	constructor(fs?: FileSystemInterface) {
		this.fs = fs ?? new IndexedDbFileSystem();
	}

	async read<T = unknown>(): Promise<T | null> {
		const text = await this.fs.readTextIfExists(SETTINGS_FILE_KEY);
		return text === null ? null : parseJson<T>(text, 'The settings file');
	}

	async write<T = unknown>(value: T): Promise<void> {
		await this.fs.writeText(SETTINGS_FILE_KEY, JSON.stringify(value, null, 2));
	}
}
