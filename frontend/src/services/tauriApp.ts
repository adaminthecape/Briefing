import { inject, type App as VueApp, type InjectionKey } from 'vue';
import type { ModelLoadTracker } from '@core/llm/local/model-load.js';
import type { NativeSttAdapter, NotificationPlatformAdapter } from '@core/ports.js';
import type { AppService } from '@core/service/app-service.js';
import { getCloudDemoConfig, getCloudDemoSessionToken } from '@/services/cloudDemo.js';
import { getNativeSttRouter } from '@/services/nativeStt.js';
import { BrowserNotificationAdapter, getNotificationRouter } from '@/services/notifications.js';
import { isTauriRuntime } from '@/services/platform.js';

export interface AppRuntime {
	service: AppService;
	notifications: NotificationPlatformAdapter;
	nativeStt: NativeSttAdapter;
	modelLoad: ModelLoadTracker;
	speech: undefined;
}

export interface AiRuntimeService {
	modelChoices: () => Promise<{ models: string[]; reason?: string }>;
	hasSecret: (keyRef: string) => Promise<boolean>;
	setSecret: (keyRef: string, value: string) => Promise<void>;
	deleteSecret: (keyRef: string) => Promise<void>;
}

/** Injection key for the singleton AppRuntime promise provided at app startup. */
export const TAURI_APP_KEY: InjectionKey<Promise<AppRuntime>> = Symbol('TauriApp');

let cachedInstancePromise: Promise<AppRuntime> | null = null;

/**
 * Returns the singleton AppRuntime container (Tauri or Browser), initializing it once on first call.
 * Resets the cached promise if initialization fails so callers can retry.
 */
export function getTauriApp(): Promise<AppRuntime> {
	if (!cachedInstancePromise) {
		cachedInstancePromise = (async (): Promise<AppRuntime> => {
			if (isTauriRuntime()) {
				const { createTauriApp } = await import('@tauri/composition.js');
				const app = await createTauriApp();
				getNativeSttRouter().useAdapter(app.nativeStt);
				await getNotificationRouter().useAdapter(app.notifications);
				return app;
			}
			const { createBrowserApp } = await import('@browser/composition.js');
			const demoConfig = getCloudDemoConfig();
			const app = await createBrowserApp({
				cloudDemo: demoConfig
					? {
							baseUrl: demoConfig.baseUrl,
							defaultModel: demoConfig.defaultModel,
							getSessionToken: demoConfig.turnstileSiteKey
								? getCloudDemoSessionToken
								: undefined,
						}
					: null,
			});
			const notifications = new BrowserNotificationAdapter();
			await getNotificationRouter().useAdapter(notifications);
			return {
				...app,
				notifications,
				nativeStt: getNativeSttRouter(),
			};
		})().catch((err) => {
			cachedInstancePromise = null;
			throw err;
		});
	}
	return cachedInstancePromise;
}

/** Convenience accessor for the core `AppService`. */
export async function getAppService(): Promise<AppService> {
	const { service } = await getTauriApp();
	return service;
}

/** Convenience accessor for the AI runtime capabilities (model discovery & secret checks). */
export async function getAiRuntimeService(): Promise<AiRuntimeService> {
	return getAppService();
}

/** Alias for `getTauriApp()` emphasizing its Tauri/Browser runtime-agnostic role. */
export function getAppRuntime(): Promise<AppRuntime> {
	return getTauriApp();
}

/** Registers the AppRuntime container on the Vue application instance. */
export function provideTauriApp(vueApp: VueApp): Promise<AppRuntime> {
	const instancePromise = getTauriApp();
	vueApp.provide(TAURI_APP_KEY, instancePromise);
	return instancePromise;
}

/** Retrieves the injected AppRuntime promise inside a Vue component setup context. */
export function useTauriApp(): Promise<AppRuntime> {
	return inject(TAURI_APP_KEY) ?? getTauriApp();
}
