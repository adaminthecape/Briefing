/**
 * Checks the text written after `"tool":` against the registry, so a small local model can only pick
 * a registered tool name or `null`. The host turns these checks into token masks.
 */
export interface ToolValueGate {
	/** True when the text can still grow into a legal value. */
	isViable(text: string): boolean;
	/** True once the text starts with a legal value, so the rest of the output is unconstrained. */
	isComplete(text: string): boolean;
}

export function toolValueGate(toolNames: readonly string[]): ToolValueGate {
	const legal = [...toolNames.map((name) => JSON.stringify(name)), 'null'];

	return {
		isViable(text) {
			const value = text.trimStart();
			return legal.some((option) => option.startsWith(value) || value.startsWith(option));
		},
		isComplete(text) {
			const value = text.trimStart();
			return legal.some((option) => value.startsWith(option));
		},
	};
}
