import { appDataDir } from '@tauri-apps/api/path';
import { createInBrowserLlmClient } from '../browser/llm/index.js';
import { AppConfigStore } from '../core/config/app-config.js';
import { ModelLoadTracker } from '../core/llm/local/model-load.js';
import { RoutingLlmClient } from '../core/llm/router.js';
import type { NativeSttAdapter, NotificationPlatformAdapter } from '../core/ports.js';
import { AppService } from '../core/service/app-service.js';
import { TauriArticleExtractor } from './article/extractor.js';
import { EnvCredentialStore } from './env/env.js';
import { TauriFileSystem } from './fs/file-system.js';
import { TauriFolderInspector } from './fs/folders.js';
import { TauriSettingsStore } from './fs/settings.js';
import { TauriLlmClient } from './llm/client.js';
import { TauriNotificationAdapter } from './notifications.js';
import { TauriSttClient } from './speech/client.js';
import { TauriNativeSttAdapter } from './speech/nativeStt.js';

export interface TauriApp {
	service: AppService;
	notifications: NotificationPlatformAdapter;
	nativeStt: NativeSttAdapter;
	/** Download and load status of the in-browser model, for the sidebar. */
	modelLoad: ModelLoadTracker;
	speech: undefined;
}

export async function createTauriApp(): Promise<TauriApp> {
	const appRoot = await appDataDir();
	const fs = new TauriFileSystem(appRoot);
	const folderInspector = new TauriFolderInspector(appRoot);
	const credentials = new EnvCredentialStore();
	const settings = new TauriSettingsStore(appRoot);
	const config = new AppConfigStore(settings, credentials);
	const modelLoad = new ModelLoadTracker();

	const service = new AppService({
		config,
		credentials,
		fs,
		folderInspector,
		llm: new RoutingLlmClient({
			http: new TauriLlmClient(),
			'in-browser': createInBrowserLlmClient(modelLoad),
		}),
		stt: new TauriSttClient(),
		articleExtractor: new TauriArticleExtractor(),
	});

	return {
		service,
		notifications: new TauriNotificationAdapter(),
		nativeStt: new TauriNativeSttAdapter(),
		modelLoad,
		speech: undefined,
	};
}
