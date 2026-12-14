import type { CredentialStore } from '../../core/ports.js';
import { PipelineError } from '../../core/utils/errors.js';

/**
 * Browser `CredentialStore` that refuses to accept or persist API keys.
 * Browser mode only supports in-browser LLM models; BYOK is restricted to desktop.
 */
export class BrowserCredentialStore implements CredentialStore {
	async lookup(_name: string): Promise<string | undefined> {
		return undefined;
	}

	async has(_name: string): Promise<boolean> {
		return false;
	}

	async set(_name: string, _value: string): Promise<void> {
		throw new PipelineError(
			'API keys are not accepted or stored in browser mode. Use an in-browser model or the desktop app for BYOK.',
			'invalid',
		);
	}

	async delete(_name: string): Promise<void> {
		// Nothing is ever stored in browser mode.
	}
}
