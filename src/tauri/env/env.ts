/** Reads and manages secrets in the OS keyring, with `.env` / process env fallback. */

import type { CredentialStore } from '../../core/ports.js';
import { invoke } from '@tauri-apps/api/core';

async function fetchEnv(name: string): Promise<string | undefined> {
	try {
		return await invoke<string>('get_env_var', { key: name });
	} catch {
		return undefined;
	}
}

async function fetchSecret(name: string): Promise<string | undefined> {
	try {
		const secret = await invoke<string | null>('get_secret', { key: name });
		return secret ?? undefined;
	} catch (error) {
		console.error(error);
		return undefined;
	}
}

function tryFromMeta(name: string): string | undefined {
	if ('env' in import.meta && typeof (import.meta as any).env[name] !== 'undefined') {
		return (import.meta as any).env[name] as string | undefined;
	}
	return undefined;
}

/** Stores a secret value in the OS keyring under `name`. */
export async function setSecret(name: string, value: string): Promise<void> {
	await invoke('set_secret', { key: name, value });
}

/** Deletes a secret from the OS keyring if present. */
export async function deleteSecret(name: string): Promise<void> {
	await invoke('delete_secret', { key: name });
}

/** Returns true when a non-empty secret exists in the OS keyring or process env. */
export async function hasSecret(name: string): Promise<boolean> {
	const value = tryFromMeta(name) ?? (await fetchSecret(name)) ?? (await fetchEnv(name));
	return typeof value === 'string' && value.trim().length > 0;
}

export class EnvCredentialStore implements CredentialStore {
	async lookup(name: string): Promise<string | undefined> {
		return tryFromMeta(name) ?? (await fetchSecret(name)) ?? (await fetchEnv(name));
	}

	async has(name: string): Promise<boolean> {
		return hasSecret(name);
	}

	async set(name: string, value: string): Promise<void> {
		await setSecret(name, value);
	}

	async delete(name: string): Promise<void> {
		await deleteSecret(name);
	}
}
