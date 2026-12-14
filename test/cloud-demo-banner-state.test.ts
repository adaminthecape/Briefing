import { describe, expect, it } from 'vitest';
import {
	CLOUD_DEMO_BANNER_STORAGE_KEY,
	createCloudDemoBannerStore,
	type CloudDemoBannerStorage,
} from '../frontend/src/state/cloudDemoBannerState.js';

function createMemoryStorage(): CloudDemoBannerStorage {
	const map = new Map<string, string>();
	return {
		getItem: (key) => map.get(key) ?? null,
		setItem: (key, value) => {
			map.set(key, value);
		},
		removeItem: (key) => {
			map.delete(key);
		},
	};
}

describe('cloudDemoBannerState', () => {
	it('defaults to visible and persists dismissal across store instances', () => {
		const storage = createMemoryStorage();
		const store1 = createCloudDemoBannerStore(storage);
		expect(store1.dismissed.value).toBe(false);

		store1.dismiss();
		expect(store1.dismissed.value).toBe(true);
		expect(storage.getItem(CLOUD_DEMO_BANNER_STORAGE_KEY)).toBe('true');

		const store2 = createCloudDemoBannerStore(storage);
		expect(store2.dismissed.value).toBe(true);

		store2.reset();
		expect(store2.dismissed.value).toBe(false);
		expect(storage.getItem(CLOUD_DEMO_BANNER_STORAGE_KEY)).toBeNull();
	});
});
