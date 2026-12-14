/**
 * Presets and defaults for the optional hosted web-demo AI backend (Cloudflare Workers AI).
 * Host-agnostic: no network calls, env vars, or browser APIs live here.
 */

export interface CloudDemoModelPreset {
	id: string;
	label: string;
	summary: string;
}

export const CLOUD_DEMO_INTEGRATION_ID = 'cloud-demo';

export const DEFAULT_CLOUD_DEMO_MODEL = '@cf/meta/llama-3.1-8b-instruct-fast';

export const CLOUD_DEMO_MODEL_PRESETS: readonly CloudDemoModelPreset[] = [
	{
		id: '@cf/meta/llama-3.1-8b-instruct-fast',
		label: 'Llama 3.1 8B Instruct (Fast)',
		summary: 'Fast hosted model on Cloudflare Workers AI with reliable basic tool calling. No download required.',
	},
	{
		id: '@cf/meta/llama-3-8b-instruct',
		label: 'Llama 3 8B Instruct',
		summary: 'Lightweight hosted model on Cloudflare Workers AI for basic chat and summaries. No download required.',
	},
];
