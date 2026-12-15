/** Returns true when running inside an Android WebView. */
export function isAndroidPlatform(): boolean {
	return typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);
}

/** Returns true when running on a mobile phone or tablet browser. */
export function isMobileDevice(): boolean {
	if (typeof navigator === 'undefined') {
		return false;
	}
	const nav = navigator as Navigator & {
		userAgentData?: { mobile?: boolean };
	};
	if (nav.userAgentData?.mobile === true) {
		return true;
	}
	if (/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent)) {
		return true;
	}
	// iPadOS 13+ reports MacIntel with multi-touch points
	if (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) {
		return true;
	}
	if (
		typeof window !== 'undefined' &&
		typeof window.matchMedia === 'function' &&
		window.matchMedia('(pointer: coarse)').matches &&
		window.innerWidth <= 900
	) {
		return true;
	}
	return false;
}

/** Returns true when the current device is mobile or has low memory / CPU cores. */
export function isConstrainedDevice(): boolean {
	if (isMobileDevice()) {
		return true;
	}
	if (typeof navigator === 'undefined') {
		return false;
	}
	const nav = navigator as Navigator & { deviceMemory?: number };
	if (typeof nav.deviceMemory === 'number' && nav.deviceMemory > 0 && nav.deviceMemory <= 4) {
		return true;
	}
	if (
		typeof navigator.hardwareConcurrency === 'number' &&
		navigator.hardwareConcurrency > 0 &&
		navigator.hardwareConcurrency <= 2
	) {
		return true;
	}
	return false;
}

/** Returns true when running inside a Tauri desktop/mobile shell. */
export function isTauriRuntime(): boolean {
	return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

/** Returns true when the current browser exposes the WebGPU API (`navigator.gpu`). */
export function hasWebGpuSupport(): boolean {
	return typeof navigator !== 'undefined' && 'gpu' in navigator && Boolean(navigator.gpu);
}

let cachedWebGpuAdapterProbe: Promise<boolean> | null = null;

/**
 * Probes whether a usable desktop WebGPU adapter is actually available.
 * Returns `false` on mobile devices to avoid freezing unified-memory mobile GPUs
 * with large fp32 neural TTS shader compilations.
 */
export function probeWebGpuAdapter(): Promise<boolean> {
	if (cachedWebGpuAdapterProbe) {
		return cachedWebGpuAdapterProbe;
	}
	cachedWebGpuAdapterProbe = (async () => {
		if (isMobileDevice() || !hasWebGpuSupport()) {
			return false;
		}
		const gpu = (
			navigator as Navigator & {
				gpu?: { requestAdapter?: () => Promise<unknown | null> };
			}
		).gpu;
		if (!gpu || typeof gpu.requestAdapter !== 'function') {
			return false;
		}
		try {
			const adapter = await Promise.race([
				gpu.requestAdapter(),
				new Promise<null>((resolve) => {
					setTimeout(() => resolve(null), 2000);
				}),
			]);
			return Boolean(adapter);
		} catch {
			return false;
		}
	})();
	return cachedWebGpuAdapterProbe;
}

/**
 * Returns true when Kokoro neural TTS is a safe default on this device
 * (non-mobile, non-constrained desktop browser with WebGPU support).
 */
export function shouldDefaultToKokoro(): boolean {
	return !isConstrainedDevice() && hasWebGpuSupport();
}

/**
 * Resolves the safest ONNX execution device for in-browser neural TTS.
 * Mobile devices always use WASM (q8) instead of WebGPU (fp32).
 */
export async function resolvePreferredTtsDevice(): Promise<'webgpu' | 'wasm'> {
	return (await probeWebGpuAdapter()) ? 'webgpu' : 'wasm';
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
