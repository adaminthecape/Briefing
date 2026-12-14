import { AppConfigStore, type AppConfig } from '../core/config/app-config.js';
import { LOCAL_MODEL_PRESETS } from '../core/llm/local/client.js';
import { ModelLoadTracker } from '../core/llm/local/model-load.js';
import { RoutingLlmClient, type LlmClientsByBackend } from '../core/llm/router.js';
import { AppService } from '../core/service/app-service.js';
import { BrowserArticleExtractor } from './article/extractor.js';
import { BrowserCredentialStore } from './env/credentials.js';
import { IndexedDbFileSystem } from './fs/file-system.js';
import { IndexedDbFolderInspector } from './fs/folders.js';
import { IndexedDbSettingsStore } from './fs/settings.js';
import {
	createCloudDemoLlmClient,
	createInBrowserLlmClient,
	type CloudDemoClientOptions,
} from './llm/index.js';
import { BrowserSttClient } from './speech/client.js';

export interface BrowserApp {
	service: AppService;
	/** Download and load status of the in-browser model, for the sidebar. */
	modelLoad: ModelLoadTracker;
	speech: undefined;
}

/** Root IndexedDB key prefix for browser storage. Customize per app. */
const BROWSER_APP_ROOT = 'briefing';
const DEFAULT_BROWSER_INTEGRATION_ID = 'in-browser';

export interface BrowserAppOptions {
	/** Optional Cloudflare Workers AI demo proxy config (web demo only). */
	cloudDemo?: CloudDemoClientOptions | null;
}

/**
 * Ensures browser mode always has an `'in-browser'` AI integration configured, and selects it
 * unless the user already has a valid browser-supported integration (`'in-browser'`, or
 * `'cloud-demo'` when the Cloud Demo proxy is enabled in this build) selected.
 */
export async function ensureDefaultBrowserIntegration(
	config: AppConfigStore,
	options: { cloudDemoEnabled?: boolean } = {},
): Promise<AppConfig> {
	const hasSaved = await config.hasSaved();
	const current = await config.get();
	const existingInBrowser = Object.entries(current.integrations).find(
		([, item]) => item.backend === 'in-browser',
	);

	const selected = current.selected_integration
		? current.integrations[current.selected_integration]
		: undefined;

	const selectedIsValidBrowserBackend =
		selected?.backend === 'in-browser' ||
		(options.cloudDemoEnabled === true && selected?.backend === 'cloud-demo');

	if (existingInBrowser && selectedIsValidBrowserBackend) {
		return current;
	}

	const defaultModel = LOCAL_MODEL_PRESETS[0]?.id ?? 'HuggingFaceTB/SmolLM2-135M-Instruct';
	const integrationId = existingInBrowser?.[0] ?? DEFAULT_BROWSER_INTEGRATION_ID;
	const baseIntegrations = hasSaved ? current.integrations : {};
	const nextIntegrations = existingInBrowser
		? current.integrations
		: {
				...baseIntegrations,
				[integrationId]: {
					backend: 'in-browser' as const,
					base_url: '',
					api_key_ref: '',
					model: defaultModel,
				},
			};

	const nextConfig: AppConfig = {
		...current,
		integrations: nextIntegrations,
		selected_integration: selectedIsValidBrowserBackend
			? current.selected_integration
			: integrationId,
	};
	await config.save(nextConfig);
	return nextConfig;
}

export async function createBrowserApp(options: BrowserAppOptions = {}): Promise<BrowserApp> {
	if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
		void navigator.storage.persist().catch(() => {});
	}

	const fs = new IndexedDbFileSystem(BROWSER_APP_ROOT);
	const folderInspector = new IndexedDbFolderInspector();
	const credentials = new BrowserCredentialStore();
	const settings = new IndexedDbSettingsStore(fs);
	const config = new AppConfigStore(settings, credentials);
	const modelLoad = new ModelLoadTracker();

	const cloudDemoEnabled = Boolean(options.cloudDemo?.baseUrl?.trim());
	const llmClients: LlmClientsByBackend = {
		'in-browser': createInBrowserLlmClient(modelLoad),
		...(cloudDemoEnabled && options.cloudDemo
			? { 'cloud-demo': createCloudDemoLlmClient(options.cloudDemo) }
			: {}),
	};

	const service = new AppService({
		config,
		credentials,
		fs,
		folderInspector,
		llm: new RoutingLlmClient(llmClients),
		stt: new BrowserSttClient(modelLoad),
		articleExtractor: new BrowserArticleExtractor(),
	});

	await ensureDefaultBrowserIntegration(config, { cloudDemoEnabled });

	return {
		service,
		modelLoad,
		speech: undefined,
	};
}
