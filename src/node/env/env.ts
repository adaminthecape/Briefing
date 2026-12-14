/** Reads secrets and other named values from `.env` and the process environment. */

import { configDotenv } from 'dotenv';
import type { CredentialStore } from '../../core/ports.js';

configDotenv({
	quiet: true,
	path: ['.env', '.env.local', '.env.development', '.env.production'],
});

export class EnvCredentialStore implements CredentialStore {
	async lookup(name: string): Promise<string | undefined> {
		return process.env[name];
	}
}
