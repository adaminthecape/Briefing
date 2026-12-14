import { computed, ref, readonly } from 'vue';
import type { AppConfig } from '@core/config/app-config.js';
import { getAppService } from '@/services/tauriApp.js';
import { createAsyncRunner } from '@/state/asyncState.js';

const settings = ref<AppConfig | null>(null);
const initialized = ref(false);
const runner = createAsyncRunner();
let inflightSettingsLoad: Promise<AppConfig | null> | null = null;

export function emptyAppConfig(): AppConfig {
	return {
		integrations: {},
	};
}

/** Loads app-level settings from storage. */
export async function loadAppSettings(): Promise<AppConfig | null> {
	const result = await runner.run(async () => {
		const service = await getAppService();
		const loaded = await service.getAppConfig();
		settings.value = loaded;
		initialized.value = true;
		return loaded;
	});
	return result ?? settings.value;
}

/** Ensures app-level settings have been loaded at least once. */
export async function ensureSettingsLoaded(): Promise<AppConfig | null> {
	if (initialized.value) {
		return settings.value;
	}
	if (!inflightSettingsLoad) {
		inflightSettingsLoad = loadAppSettings().finally(() => {
			inflightSettingsLoad = null;
		});
	}
	return inflightSettingsLoad;
}

/** Persists updated app-level settings and updates reactive state. */
export async function saveAppSettings(next: AppConfig): Promise<boolean> {
	const ok = await runner.run(async () => {
		const service = await getAppService();
		await service.saveAppConfig(next);
		settings.value = next;
		initialized.value = true;
		return true;
	});
	return ok ?? false;
}

/** Exposes reactive app-level settings and actions. */
export function useSettingsState() {
	return {
		settings: readonly(settings),
		initialized: readonly(initialized),
		loading: computed(() => runner.status.loading),
		error: computed(() => runner.status.error),
		loadAppSettings,
		ensureSettingsLoaded,
		saveAppSettings,
		setSettingsError: runner.setError,
	};
}
