import { readonly, ref } from 'vue';

export const CLOUD_DEMO_BANNER_STORAGE_KEY = 'briefing.cloud_demo_banner_dismissed';
const DISMISSED_VALUE = 'true';

export type CloudDemoBannerStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function getBrowserStorage(): CloudDemoBannerStorage | null {
	if (typeof window === 'undefined') {
		return null;
	}
	try {
		return window.localStorage;
	} catch {
		return null;
	}
}

function readDismissed(storage: CloudDemoBannerStorage | null): boolean {
	if (!storage) {
		return false;
	}
	try {
		return storage.getItem(CLOUD_DEMO_BANNER_STORAGE_KEY) === DISMISSED_VALUE;
	} catch {
		return false;
	}
}

/**
 * Creates a persisted state store for the Cloud Demo AI chat notice banner.
 * Defaults to `window.localStorage` in browser environments.
 */
export function createCloudDemoBannerStore(
	storage: CloudDemoBannerStorage | null = getBrowserStorage(),
) {
	const dismissed = ref(readDismissed(storage));

	function dismiss(): void {
		dismissed.value = true;
		if (!storage) {
			return;
		}
		try {
			storage.setItem(CLOUD_DEMO_BANNER_STORAGE_KEY, DISMISSED_VALUE);
		} catch {
			// Ignore storage quota/privacy-mode errors; in-memory state still hides the banner.
		}
	}

	function reset(): void {
		dismissed.value = false;
		if (!storage) {
			return;
		}
		try {
			storage.removeItem(CLOUD_DEMO_BANNER_STORAGE_KEY);
		} catch {
			// Ignore storage access errors.
		}
	}

	return {
		dismissed: readonly(dismissed),
		dismiss,
		reset,
	};
}

const defaultStore = createCloudDemoBannerStore();

/** Persists dismissal of the Cloud Demo AI chat banner to localStorage. */
export function dismissCloudDemoBanner(): void {
	defaultStore.dismiss();
}

/** Clears the saved dismissal flag so the Cloud Demo AI chat banner will show again. */
export function resetCloudDemoBanner(): void {
	defaultStore.reset();
}

/** Returns reactive Cloud Demo AI banner dismissal state and actions. */
export function useCloudDemoBannerState() {
	return {
		dismissed: defaultStore.dismissed,
		dismiss: dismissCloudDemoBanner,
		reset: resetCloudDemoBanner,
	};
}
