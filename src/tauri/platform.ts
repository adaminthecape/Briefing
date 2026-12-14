import { invoke } from '@tauri-apps/api/core';
import { appDataDir, isAbsolute, resolve } from '@tauri-apps/api/path';
import { mkdir } from '@tauri-apps/plugin-fs';

/**
 * Resolves a workspace's configured path to an absolute host path.
 * Relative paths are resolved under the Tauri app data directory.
 */
async function resolveWorkspaceFolderPath(workspacePath: string): Promise<string> {
	if (await isAbsolute(workspacePath)) {
		return resolve(workspacePath);
	}
	const root = await appDataDir();
	return resolve(root, workspacePath);
}

/**
 * Resolves a category's folder path within a workspace.
 */
async function resolveCategoryFolderPath(
	workspacePath: string,
	categoryId: string,
): Promise<string> {
	const wsRoot = await resolveWorkspaceFolderPath(workspacePath);
	return resolve(wsRoot, 'categories', categoryId);
}

/**
 * Opens the given directory path in the platform's native file explorer.
 */
async function openFolderInExplorer(path: string): Promise<void> {
	await invoke('open_in_file_explorer', { path });
}

/**
 * Resolves and opens a workspace folder in the platform's native file explorer.
 */
export async function openWorkspaceFolder(workspacePath: string): Promise<void> {
	const resolved = await resolveWorkspaceFolderPath(workspacePath);
	await openFolderInExplorer(resolved);
}

/**
 * Resolves and opens a category folder in the platform's native file explorer.
 */
export async function openCategoryFolder(
	workspacePath: string,
	categoryId: string,
): Promise<void> {
	const resolved = await resolveCategoryFolderPath(workspacePath, categoryId);
	await openFolderInExplorer(resolved);
}

/**
 * Ensures the `models/whisper` directory exists in app data and opens it in the native file explorer.
 */
export async function openWhisperModelsFolder(): Promise<void> {
	const root = await appDataDir();
	const resolved = await resolve(root, 'models', 'whisper');
	await mkdir(resolved, { recursive: true });
	await openFolderInExplorer(resolved);
}
