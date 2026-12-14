/**
 * Which implementation answers a chat request. `http` calls an OpenAI-compatible endpoint through the
 * host's transport. `in-browser` runs a small model on the device.
 */
export const LLM_BACKENDS = ['http', 'in-browser'] as const;

export type LlmBackend = (typeof LLM_BACKENDS)[number];

export const DEFAULT_LLM_BACKEND: LlmBackend = 'http';
