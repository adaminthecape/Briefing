/**
 * Which implementation answers a chat request:
 * - `http` calls a user-configured OpenAI-compatible endpoint through the host's transport.
 * - `in-browser` runs a small model on the device via WebGPU/WASM.
 * - `cloud-demo` calls a host-configured, keyless demo proxy (e.g. Cloudflare Workers AI)
 *   for low-spec web-demo devices with explicit user opt-in.
 */
export const LLM_BACKENDS = ['http', 'in-browser', 'cloud-demo'] as const;

export type LlmBackend = (typeof LLM_BACKENDS)[number];

export const DEFAULT_LLM_BACKEND: LlmBackend = 'http';

/** Returns true when a backend requires no user-supplied API key reference. */
export function isKeylessLlmBackend(backend: LlmBackend | undefined): boolean {
	return backend === 'in-browser' || backend === 'cloud-demo';
}
