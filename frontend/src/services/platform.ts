/** Returns true when running inside an Android WebView. */
export function isAndroidPlatform(): boolean {
	return typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);
}

/** Returns true when running inside a Tauri desktop/mobile shell. */
export function isTauriRuntime(): boolean {
	return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

/** Returns true when the current browser exposes the WebGPU API (`navigator.gpu`). */
export function hasWebGpuSupport(): boolean {
	return typeof navigator !== 'undefined' && 'gpu' in navigator && Boolean(navigator.gpu);
}

/** Returns true when opening a local OS folder in File Explorer / Finder is supported. */
export function canOpenLocalFolder(): boolean {
	return isTauriRuntime() && !isAndroidPlatform();
}

/** Returns true when secure BYOK / remote HTTP integrations are supported. */
export function supportsByokIntegrations(): boolean {
	return isTauriRuntime();
}

function assertDesktopTauri(): void {
	if (!canOpenLocalFolder()) {
		throw new Error('Opening local folders is only supported in the desktop app.');
	}
}

/** Opens a workspace folder in the host file explorer (desktop Tauri only). */
export async function openWorkspaceFolder(workspacePath: string): Promise<void> {
	assertDesktopTauri();
	const { openWorkspaceFolder: openInTauri } = await import('@tauri/platform.js');
	await openInTauri(workspacePath);
}

/** Opens a category folder in the host file explorer (desktop Tauri only). */
export async function openCategoryFolder(workspacePath: string, categoryId: string): Promise<void> {
	assertDesktopTauri();
	const { openCategoryFolder: openInTauri } = await import('@tauri/platform.js');
	await openInTauri(workspacePath, categoryId);
}

/** Opens the Whisper models folder in the host file explorer (desktop Tauri only). */
export async function openWhisperModelsFolder(): Promise<void> {
	assertDesktopTauri();
	const { openWhisperModelsFolder: openInTauri } = await import('@tauri/platform.js');
	await openInTauri();
}
