import type { CredentialStore, SettingsStore } from '../src/core/ports.js';

export function memorySettings(initial?: string): SettingsStore & { text?: string } {
	const store: SettingsStore & { text?: string } = {
		text: initial,
		async read<T>() {
			return store.text === undefined ? null : (JSON.parse(store.text) as T);
		},
		async write<T>(value: T) {
			store.text = JSON.stringify(value);
		},
	};
	return store;
}

export function credentials(values: Record<string, string | undefined> = {}): CredentialStore {
	const store = { ...values };
	return {
		async lookup(name) {
			return store[name];
		},
		async has(name) {
			return store[name] !== undefined;
		},
		async set(name, value) {
			store[name] = value;
		},
		async delete(name) {
			delete store[name];
		},
	};
}
