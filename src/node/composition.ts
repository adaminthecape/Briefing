import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AppConfigStore } from '../core/config/app-config.js';
import { chat, listProviderModels, type LlmClient } from '../core/llm/openai.js';
import { RoutingLlmClient } from '../core/llm/router.js';
import { AppService } from '../core/service/app-service.js';
import { NodeArticleExtractor } from './article/extractor.js';
import { EnvCredentialStore } from './env/env.js';
import { FileSettingsStore } from './fs/FileSettingsStore.js';
import { NodeFileSystem } from './fs/NodeFileSystem.js';
import { NodeFolderInspector } from './fs/NodeFolderInspector.js';
import { createSpeech, type SpeechEngine } from './speech/index.js';
import { createNodeSttClient } from './speech/stt.js';

export interface NodeApp {
	service: AppService;
	speech: SpeechEngine;
}

class NodeLlmClient implements LlmClient {
	chat = chat;
	listModels = listProviderModels;
}

/**
 * The Node composition root. It is the only place that knows the app folder and the host
 * adapters, so the core code and CLI entry points receive ready-made services.
 */
export function createNodeApp(): NodeApp {
	const appRoot = fileURLToPath(new URL('../..', import.meta.url));
	const fs = new NodeFileSystem(appRoot);
	const folderInspector = new NodeFolderInspector(appRoot);
	const credentials = new EnvCredentialStore();
	const settings = new FileSettingsStore(appRoot, (path) => new NodeFileSystem(path));
	const config = new AppConfigStore(settings, credentials);
	const modelsDir = join(appRoot, 'models');
	const speech = createSpeech(modelsDir, () => config.getVoiceSettings());

	const service = new AppService({
		config,
		credentials,
		fs,
		folderInspector,
		llm: new RoutingLlmClient({
			http: new NodeLlmClient(),
		}),
		stt: createNodeSttClient(modelsDir),
		articleExtractor: new NodeArticleExtractor(),
	});

	return {
		service,
		speech,
	};
}
