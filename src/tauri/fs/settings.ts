import { dirname, join } from '@tauri-apps/api/path';
import { TauriFileSystem } from './file-system.js';
import type { SettingsStore } from '../../core/ports.js';
import { parseJson } from '../../core/utils/json.js';

/** Stores the app settings as `data/settings.json` under the agent-pipeline folder. */
export class TauriSettingsStore implements SettingsStore {
	private readonly appRoot: string;
	private readonly fileName: string = 'settings.json';
	private path: string | undefined;

	constructor(appRoot: string) {
		this.appRoot = appRoot;
	}

	async resolvePath(): Promise<string> {
		if (!this.path) {
			this.path = await join(this.appRoot, 'data', this.fileName);
		}
		return dirname(this.path);
	}

	async read<T = unknown>(): Promise<T | null> {
		const files = new TauriFileSystem(await this.resolvePath());
		const text = await files.readTextIfExists(this.fileName);
		return text === null ? null : parseJson<T>(text, 'The settings file');
	}

	async write<T = unknown>(value: T): Promise<void> {
		const files = new TauriFileSystem(await this.resolvePath());
		await files.ensureDirectory('');
		await files.writeText(this.fileName, JSON.stringify(value, null, 2));
	}
}
