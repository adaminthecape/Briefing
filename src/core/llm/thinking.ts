import { PipelineError } from "../utils/errors.js";

/** Thinking levels offered in settings and the chat. `false` turns thinking off. */
export const THINKING_LEVELS = ['low', 'high', 'max'] as const;
export type ThinkingLevel = (typeof THINKING_LEVELS)[number];
export const NAMED_THINKING_LEVELS = ['low', 'high', 'max'] as const;
export const DEFAULT_THINKING: ThinkingLevel = 'low';

export function isThinkingLevel(value: unknown): value is ThinkingLevel {
	return (THINKING_LEVELS as readonly unknown[]).includes(value);
}

export function assertThinkingLevel(value: unknown): void {
	if (value && !isThinkingLevel(value)) {
		throw new PipelineError(`Invalid thinking level "${String(value)}".`, 'invalid');
	}
}