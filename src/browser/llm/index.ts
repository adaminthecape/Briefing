import { LocalLlmClient } from '../../core/llm/local/client.js';
import { ModelLoadTracker } from '../../core/llm/local/model-load.js';
import type { LlmClient } from '../../core/llm/openai.js';
import { TransformersLocalModelRuntime } from './transformers-runtime.js';

/** The in-browser `LlmClient`. Only the host that can run WebGPU models should register it. */
export function createInBrowserLlmClient(loadTracker = new ModelLoadTracker()): LlmClient {
	return new LocalLlmClient(new TransformersLocalModelRuntime(loadTracker));
}
