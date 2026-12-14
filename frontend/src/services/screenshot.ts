import { domToBlob } from 'modern-screenshot';
import type { BottomNavBreadcrumbItem } from '@/components/sidebar/BottomNavBar.vue';
import type { ActiveView } from '@/state/navigationState.js';

const IDB_NAME = 'prepbench-demo-tools';
const IDB_STORE = 'handles';
const IDB_DIR_KEY = 'screenshot-directory';

interface DirectoryPickerWindow extends Window {
	showDirectoryPicker?: (options?: {
		id?: string;
		mode?: 'read' | 'readwrite';
	}) => Promise<FileSystemDirectoryHandle>;
}

interface PermissionCapableHandle extends FileSystemDirectoryHandle {
	queryPermission?: (descriptor: { mode?: 'read' | 'readwrite' }) => Promise<PermissionState>;
	requestPermission?: (descriptor: { mode?: 'read' | 'readwrite' }) => Promise<PermissionState>;
}

export type SaveScreenshotResult =
	| { status: 'saved'; mode: 'directory'; directoryName: string; filename: string }
	| { status: 'saved'; mode: 'download'; filename: string }
	| { status: 'cancelled' };

/** Returns true when the demo screenshot dock is explicitly enabled via `.env`. */
export function isDemoScreenshotEnabled(): boolean {
	const raw = import.meta.env.VITE_DEMO_SCREENSHOT;
	return raw === 'true' || raw === '1';
}

function sanitizeSegment(value: string): string {
	return value
		.trim()
		.replace(/[^a-zA-Z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '');
}

function formatTimestamp(date: Date): string {
	const pad = (n: number) => String(n).padStart(2, '0');
	const yyyy = date.getFullYear();
	const mm = pad(date.getMonth() + 1);
	const dd = pad(date.getDate());
	const hh = pad(date.getHours());
	const min = pad(date.getMinutes());
	const ss = pad(date.getSeconds());
	return `${yyyy}${mm}${dd}_${hh}${min}${ss}`;
}

/**
 * Builds a clean, filesystem-safe location label (preserving case) from breadcrumbs.
 */
export function buildScreenshotLocationName(
	breadcrumbs: readonly BottomNavBreadcrumbItem[],
	activeView: ActiveView,
): string {
	const parts = breadcrumbs.map((crumb) => sanitizeSegment(crumb.label)).filter(Boolean);
	return parts.length > 0 ? parts.join('--') : sanitizeSegment(activeView) || 'Screen';
}

/**
 * Builds a timestamped `.png` filename reflecting the current UI location.
 */
export function buildScreenshotFilename(
	locationName: string,
	date: Date = new Date(),
): string {
	const safeLocation = sanitizeSegment(locationName) || 'Screen';
	return `${formatTimestamp(date)}_${safeLocation}.png`;
}

function openHandlesDb(): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		const request = indexedDB.open(IDB_NAME, 1);
		request.onupgradeneeded = () => {
			if (!request.result.objectStoreNames.contains(IDB_STORE)) {
				request.result.createObjectStore(IDB_STORE);
			}
		};
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	});
}

export async function getSavedDirectoryHandle(): Promise<FileSystemDirectoryHandle | null> {
	if (typeof indexedDB === 'undefined') {
		return null;
	}
	try {
		const db = await openHandlesDb();
		return await new Promise((resolve, reject) => {
			const tx = db.transaction(IDB_STORE, 'readonly');
			const req = tx.objectStore(IDB_STORE).get(IDB_DIR_KEY);
			req.onsuccess = () => resolve((req.result as FileSystemDirectoryHandle | undefined) ?? null);
			req.onerror = () => reject(req.error);
		});
	} catch {
		return null;
	}
}

async function saveDirectoryHandle(handle: FileSystemDirectoryHandle): Promise<void> {
	if (typeof indexedDB === 'undefined') {
		return;
	}
	try {
		const db = await openHandlesDb();
		await new Promise<void>((resolve, reject) => {
			const tx = db.transaction(IDB_STORE, 'readwrite');
			tx.objectStore(IDB_STORE).put(handle, IDB_DIR_KEY);
			tx.oncomplete = () => resolve();
			tx.onerror = () => reject(tx.error);
		});
	} catch {
		// Non-fatal: handle still works for the current session in memory.
	}
}

export async function clearSavedDirectoryHandle(): Promise<void> {
	if (typeof indexedDB === 'undefined') {
		return;
	}
	try {
		const db = await openHandlesDb();
		await new Promise<void>((resolve, reject) => {
			const tx = db.transaction(IDB_STORE, 'readwrite');
			tx.objectStore(IDB_STORE).delete(IDB_DIR_KEY);
			tx.oncomplete = () => resolve();
			tx.onerror = () => reject(tx.error);
		});
	} catch {
		// Ignore cleanup errors.
	}
}

export function supportsDirectoryPicker(): boolean {
	return (
		typeof window !== 'undefined' &&
		typeof (window as DirectoryPickerWindow).showDirectoryPicker === 'function'
	);
}

async function ensureWritePermission(handle: FileSystemDirectoryHandle): Promise<boolean> {
	const permHandle = handle as PermissionCapableHandle;
	if (typeof permHandle.queryPermission === 'function') {
		const current = await permHandle.queryPermission({ mode: 'readwrite' });
		if (current === 'granted') {
			return true;
		}
	}
	if (typeof permHandle.requestPermission === 'function') {
		const requested = await permHandle.requestPermission({ mode: 'readwrite' });
		return requested === 'granted';
	}
	return true;
}

export async function pickScreenshotDirectory(): Promise<FileSystemDirectoryHandle | null> {
	const picker = (window as DirectoryPickerWindow).showDirectoryPicker;
	if (!picker) {
		return null;
	}
	try {
		const handle = await picker({ id: 'demo-screenshots', mode: 'readwrite' });
		await saveDirectoryHandle(handle);
		return handle;
	} catch (err) {
		if (err instanceof DOMException && err.name === 'AbortError') {
			return null;
		}
		throw err;
	}
}

async function waitNextFrame(): Promise<void> {
	await new Promise<void>((resolve) => {
		requestAnimationFrame(() => resolve());
	});
}

async function captureViewportPng(): Promise<Blob> {
	const blob = await domToBlob(document.body, {
		scale: Math.min(window.devicePixelRatio || 1, 2),
		filter: (node) =>
			!(node instanceof HTMLElement && node.dataset.screenshotIgnore === 'true'),
	});
	if (!blob) {
		throw new Error('Failed to render screenshot image.');
	}
	return blob;
}

function triggerBrowserDownload(blob: Blob, filename: string): void {
	const url = URL.createObjectURL(blob);
	const link = document.createElement('a');
	link.href = url;
	link.download = filename;
	document.body.appendChild(link);
	link.click();
	link.remove();
	setTimeout(() => URL.revokeObjectURL(url), 1000);
}

let sessionDirectoryHandle: FileSystemDirectoryHandle | null = null;

/**
 * Captures the current tab's DOM as a PNG and writes it to the previously chosen
 * directory (prompting once if needed), or falls back to a browser download.
 */
export async function captureAndSaveScreenshot(
	filename: string,
	options?: { forcePickDirectory?: boolean },
): Promise<SaveScreenshotResult> {
	if (supportsDirectoryPicker()) {
		let handle = options?.forcePickDirectory
			? null
			: (sessionDirectoryHandle ?? (await getSavedDirectoryHandle()));

		if (handle) {
			const granted = await ensureWritePermission(handle);
			if (!granted) {
				handle = null;
			}
		}

		if (!handle) {
			handle = await pickScreenshotDirectory();
			if (!handle) {
				return { status: 'cancelled' };
			}
			await waitNextFrame();
		}

		sessionDirectoryHandle = handle;
		const blob = await captureViewportPng();
		const fileHandle = await handle.getFileHandle(filename, { create: true });
		const writable = await fileHandle.createWritable();
		await writable.write(blob);
		await writable.close();

		return {
			status: 'saved',
			mode: 'directory',
			directoryName: handle.name,
			filename,
		};
	}

	const blob = await captureViewportPng();
	triggerBrowserDownload(blob, filename);
	return {
		status: 'saved',
		mode: 'download',
		filename,
	};
}
