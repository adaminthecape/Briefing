import { describe, expect, it } from 'vitest';
import {
	createWelcomeStore,
	WELCOME_STORAGE_KEY,
	type WelcomeStorage,
} from '../frontend/src/state/welcomeState.js';

function createMemoryStorage(initial: Record<string, string> = {}): WelcomeStorage {
	const data = new Map<string, string>(Object.entries(initial));
	return {
		getItem(key: string): string | null {
			return data.get(key) ?? null;
		},
		setItem(key: string, value: string): void {
			data.set(key, value);
		},
		removeItem(key: string): void {
			data.delete(key);
		},
	};
}

describe('welcomeState', () => {
	it('shows welcome screen when the localStorage flag is not set', () => {
		const storage = createMemoryStorage();
		const store = createWelcomeStore(storage);

		expect(store.hasSeenWelcome.value).toBe(false);
		expect(store.showWelcome.value).toBe(true);
	});

	it('hides welcome screen when the localStorage flag is already set', () => {
		const storage = createMemoryStorage({ [WELCOME_STORAGE_KEY]: 'true' });
		const store = createWelcomeStore(storage);

		expect(store.hasSeenWelcome.value).toBe(true);
		expect(store.showWelcome.value).toBe(false);
	});

	it('hides welcome screen for the current session only on dismissWelcomeOnce', () => {
		const storage = createMemoryStorage();
		const store = createWelcomeStore(storage);

		store.dismissWelcomeOnce();

		expect(storage.getItem(WELCOME_STORAGE_KEY)).toBeNull();
		expect(store.hasSeenWelcome.value).toBe(true);
		expect(store.showWelcome.value).toBe(false);

		const nextSessionStore = createWelcomeStore(storage);
		expect(nextSessionStore.hasSeenWelcome.value).toBe(false);
		expect(nextSessionStore.showWelcome.value).toBe(true);
	});

	it('persists the flag and hides welcome screen on completeWelcome', () => {
		const storage = createMemoryStorage();
		const store = createWelcomeStore(storage);

		store.completeWelcome();

		expect(storage.getItem(WELCOME_STORAGE_KEY)).toBe('true');
		expect(store.hasSeenWelcome.value).toBe(true);
		expect(store.showWelcome.value).toBe(false);
	});

	it('clears the flag and shows welcome screen again on resetWelcome', () => {
		const storage = createMemoryStorage({ [WELCOME_STORAGE_KEY]: 'true' });
		const store = createWelcomeStore(storage);

		store.resetWelcome();

		expect(storage.getItem(WELCOME_STORAGE_KEY)).toBeNull();
		expect(store.hasSeenWelcome.value).toBe(false);
		expect(store.showWelcome.value).toBe(true);
	});

	it('handles missing or throwing storage gracefully', () => {
		const throwingStorage: WelcomeStorage = {
			getItem() {
				throw new Error('storage blocked');
			},
			setItem() {
				throw new Error('quota exceeded');
			},
			removeItem() {
				throw new Error('storage blocked');
			},
		};

		const store = createWelcomeStore(throwingStorage);
		expect(store.showWelcome.value).toBe(true);

		store.completeWelcome();
		expect(store.showWelcome.value).toBe(false);

		const nullStore = createWelcomeStore(null);
		expect(nullStore.showWelcome.value).toBe(true);
		nullStore.completeWelcome();
		expect(nullStore.showWelcome.value).toBe(false);
	});
});
