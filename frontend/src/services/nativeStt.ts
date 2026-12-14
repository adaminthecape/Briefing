import type { NativeSttAdapter, NativeSttSession } from '@core/ports.js';
import { isAndroidPlatform, isTauriRuntime } from '@/services/platform.js';

export type { NativeSttAdapter, NativeSttSession };

/**
 * Fallback native STT adapter when running outside a Tauri mobile host.
 */
class UnsupportedNativeSttAdapter implements NativeSttAdapter {
	async startSession(): Promise<NativeSttSession> {
		throw new Error('Native Android speech recognition is not available in this runtime.');
	}
}

/**
 * Intermediary that routes native STT session requests to the registered host adapter.
 */
export class NativeSttRouter {
	private adapter: NativeSttAdapter;

	constructor(initialAdapter: NativeSttAdapter = new UnsupportedNativeSttAdapter()) {
		this.adapter = initialAdapter;
	}

	useAdapter(nextAdapter: NativeSttAdapter): void {
		this.adapter = nextAdapter;
	}

	async startSession(): Promise<NativeSttSession> {
		return this.adapter.startSession();
	}
}

let defaultRouter: NativeSttRouter | null = null;

/** Returns the singleton NativeSttRouter for the current runtime. */
export function getNativeSttRouter(): NativeSttRouter {
	if (!defaultRouter) {
		defaultRouter = new NativeSttRouter();
	}
	return defaultRouter;
}

/** Returns true when running inside an Android Tauri WebView. */
export function isNativeAndroidSttAvailable(): boolean {
	return isTauriRuntime() && isAndroidPlatform();
}

export { isAndroidPlatform };

/**
 * Starts a native Android `SpeechRecognizer` session through the registered host adapter.
 */
export async function startNativeAndroidStt(): Promise<NativeSttSession> {
	return getNativeSttRouter().startSession();
}
