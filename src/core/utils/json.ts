import { PipelineError } from './errors.js';

export function parseJson<T = unknown>(text: string, label: string): T {
	try {
		return JSON.parse(text) as T;
	} catch {
		throw new PipelineError(`${label} is not valid JSON.`);
	}
}
