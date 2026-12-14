/** Providers offered when no AI integration is saved yet. */
export const DEFAULT_PROVIDERS = ['ollama'];

/** Models offered when the provider's model list cannot be loaded. */
export const FALLBACK_MODELS = ['gemma4:e2b'];

/** The options plus the current value, without duplicates. An empty current value is not added. */
export function choiceList(options: readonly string[], current: string): string[] {
	return current === '' ? [...new Set(options)] : [...new Set([...options, current])];
}
