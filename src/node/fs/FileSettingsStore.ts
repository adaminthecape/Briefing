import { dirname, join } from 'node:path';
import type { FileSystemInterface, SettingsStore } from '../../core/ports.js';
import { parseJson } from '../../core/utils/json.js';

/** Stores the app settings as `data/settings.json` under the agent-pipeline folder. */
export class FileSettingsStore implements SettingsStore {
	private readonly path: string;

	private readonly fs: FileSystemInterface;

	constructor(appRoot: string, getFs: (path: string) => FileSystemInterface) {
		this.path = join(appRoot, 'data', 'settings.json');
		this.fs = getFs(this.path);
	}

	async read<T = unknown>(): Promise<T | null> {
		const text = await this.fs.readTextIfExists(this.path);
		return text === null ? null : parseJson<T>(text, 'The settings file');
	}

	async write<T = unknown>(value: T): Promise<void> {
		await this.fs.ensureDirectory(dirname(this.path));
		await this.fs.writeText(this.path, JSON.stringify(value, null, 2));
	}
}
