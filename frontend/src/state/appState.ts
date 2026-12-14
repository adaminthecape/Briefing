import { computed, reactive } from 'vue';
import {
	ensureSettingsLoaded,
	loadAppSettings,
	saveAppSettings,
	useSettingsState,
} from '@/state/settingsState.js';
import {
	addIntegration,
	refreshIntegrationSecrets,
	refreshModels,
	removeIntegration,
	selectIntegration,
	setIntegrationModel,
	updateIntegration,
	useIntegrationState,
	type IntegrationPayload,
	type NewIntegrationInput,
} from '@/state/integrationState.js';
import { useModelLoadState } from '@/state/modelLoadState.js';

export type { IntegrationPayload, NewIntegrationInput };

let inflightInit: Promise<void> | null = null;

/** Loads app settings, refreshes integration secret status, and fetches model choices. */
export async function initializeAppState(): Promise<void> {
	if (!inflightInit) {
		inflightInit = (async () => {
			await ensureSettingsLoaded();
			await refreshIntegrationSecrets();
			await refreshModels();
		})().finally(() => {
			inflightInit = null;
		});
	}
	return inflightInit;
}

/** Exposes reactive app state (settings, AI integrations, and model loading status). */
export function useAppState() {
	const settingsState = useSettingsState();
	const integrationState = useIntegrationState();
	const { status: modelLoadStatus } = useModelLoadState();

	const loading = computed(
		() => settingsState.loading.value || integrationState.loading.value,
	);
	const error = computed(
		() => settingsState.error.value ?? integrationState.error.value ?? null,
	);

	const state = reactive({
		settings: settingsState.settings,
		initialized: settingsState.initialized,
		integrations: integrationState.integrations,
		selectedIntegrationId: integrationState.selectedIntegrationId,
		selectedModel: integrationState.selectedModel,
		availableModels: integrationState.availableModels,
		modelsLoading: integrationState.modelsLoading,
		modelsFallbackReason: integrationState.modelsFallbackReason,
		configuredSecrets: integrationState.configuredSecrets,
		modelLoad: modelLoadStatus,
		loading,
		error,
	});

	return {
		state,
		initializeAppState,
		loadAppSettings,
		saveAppSettings,
		selectIntegration,
		addIntegration,
		updateIntegration,
		removeIntegration,
		setIntegrationModel,
		refreshModels,
		refreshIntegrationSecrets,
	};
}
