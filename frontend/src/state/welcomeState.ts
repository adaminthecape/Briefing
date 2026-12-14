import { computed, readonly, ref } from 'vue';

export const WELCOME_STORAGE_KEY = 'briefing.welcome_seen';
const WELCOME_SEEN_VALUE = 'true';

export type WelcomeStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function getBrowserStorage(): WelcomeStorage | null {
	if (typeof window === 'undefined') {
		return null;
	}
	try {
		return window.localStorage;
	} catch {
		return null;
	}
}

function readWelcomeSeen(storage: WelcomeStorage | null): boolean {
	if (!storage) {
		return false;
	}
	try {
		return storage.getItem(WELCOME_STORAGE_KEY) === WELCOME_SEEN_VALUE;
	} catch {
		return false;
	}
}

/**
 * Creates a welcome-screen state store backed by the provided storage adapter.
 * Defaults to `window.localStorage` in browser environments.
 */
export function createWelcomeStore(storage: WelcomeStorage | null = getBrowserStorage()) {
	const hasSeenWelcome = ref(readWelcomeSeen(storage));
	const showWelcome = computed(() => !hasSeenWelcome.value);

	function dismissWelcomeOnce(): void {
		hasSeenWelcome.value = true;
	}

	function completeWelcome(): void {
		hasSeenWelcome.value = true;
		if (!storage) {
			return;
		}
		try {
			storage.setItem(WELCOME_STORAGE_KEY, WELCOME_SEEN_VALUE);
		} catch {
			// Ignore storage quota/privacy-mode errors; in-memory state still dismisses the screen.
		}
	}

	function resetWelcome(): void {
		hasSeenWelcome.value = false;
		if (!storage) {
			return;
		}
		try {
			storage.removeItem(WELCOME_STORAGE_KEY);
		} catch {
			// Ignore storage access errors.
		}
	}

	return {
		hasSeenWelcome: readonly(hasSeenWelcome),
		showWelcome,
		dismissWelcomeOnce,
		completeWelcome,
		resetWelcome,
	};
}

const defaultWelcomeStore = createWelcomeStore();

/** Hides the welcome screen for the current session without persisting to localStorage. */
export function dismissWelcomeOnce(): void {
	defaultWelcomeStore.dismissWelcomeOnce();
}

/** Marks the welcome screen as seen and persists the flag to localStorage. */
export function completeWelcome(): void {
	defaultWelcomeStore.completeWelcome();
}

/** Clears the welcome flag so the welcome screen will be shown again. */
export function resetWelcome(): void {
	defaultWelcomeStore.resetWelcome();
}

/** Returns reactive welcome-screen visibility state and actions. */
export function useWelcomeState() {
	return {
		hasSeenWelcome: defaultWelcomeStore.hasSeenWelcome,
		showWelcome: defaultWelcomeStore.showWelcome,
		dismissWelcomeOnce,
		completeWelcome,
		resetWelcome,
	};
}
