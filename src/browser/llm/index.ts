import { LocalLlmClient } from '../../core/llm/local/client.js';
import { ModelLoadTracker } from '../../core/llm/local/model-load.js';
import type { LlmClient } from '../../core/llm/openai.js';
import {
	BrowserCloudDemoLlmClient,
	type CloudDemoClientOptions,
} from './cloud-demo-client.js';
import { TransformersLocalModelRuntime } from './transformers-runtime.js';

/** The in-browser `LlmClient`. Only the host that can run WebGPU models should register it. */
export function createInBrowserLlmClient(loadTracker = new ModelLoadTracker()): LlmClient {
	return new LocalLlmClient(new TransformersLocalModelRuntime(loadTracker));
}

/** The optional hosted Cloudflare Workers AI demo client (browser web-demo only). */
export function createCloudDemoLlmClient(options: CloudDemoClientOptions): LlmClient {
	return new BrowserCloudDemoLlmClient(options);
}

export { BrowserCloudDemoLlmClient, type CloudDemoClientOptions };
