import { computed, readonly, ref, watch } from 'vue';
import { AppSettings, type AppConfig, type Integration } from '@core/config/app-config.js';
import { isKeylessLlmBackend } from '@core/llm/backend.js';
import { isCloudDemoAvailable } from '@/services/cloudDemo.js';
import { getAiRuntimeService } from '@/services/tauriApp.js';
import { supportsByokIntegrations } from '@/services/platform.js';
import {
	emptyAppConfig,
	saveAppSettings,
	useSettingsState,
} from '@/state/settingsState.js';
import { createAsyncRunner, toErrorMessage } from '@/state/asyncState.js';

export interface AiProviderRuntime {
	listModels: () => Promise<{ models: string[]; reason?: string }>;
	hasSecret: (keyRef: string) => Promise<boolean>;
	setSecret: (keyRef: string, value: string) => Promise<void>;
	deleteSecret: (keyRef: string) => Promise<void>;
}

let activeAiRuntime: AiProviderRuntime | null = null;

function getAiProviderRuntime(): AiProviderRuntime {
	if (!activeAiRuntime) {
		activeAiRuntime = {
			listModels: async () => {
				const runtime = await getAiRuntimeService();
				return runtime.modelChoices();
			},
			hasSecret: async (keyRef) => {
				const runtime = await getAiRuntimeService();
				return runtime.hasSecret(keyRef);
			},
			setSecret: async (keyRef, value) => {
				const runtime = await getAiRuntimeService();
				return runtime.setSecret(keyRef, value);
			},
			deleteSecret: async (keyRef) => {
				const runtime = await getAiRuntimeService();
				return runtime.deleteSecret(keyRef);
			},
		};
	}
	return activeAiRuntime;
}

/** Overrides the default pipeline-backed AI provider runtime (e.g. for custom backends). */
export function setAiProviderRuntime(runtime: AiProviderRuntime): void {
	activeAiRuntime = runtime;
}

export interface IntegrationPayload extends Integration {
	apiKey?: string;
}

export interface NewIntegrationInput extends IntegrationPayload {
	id: string;
	select?: boolean;
}

const runner = createAsyncRunner();
const configuredSecrets = ref<Record<string, boolean>>({});
const availableModels = ref<string[]>([]);
const modelsLoading = ref(false);
const modelsFallbackReason = ref<string | null>(null);
let modelsRequestId = 0;
let modelsWatcherStarted = false;

/** Fetches available models for the currently selected AI integration. */
export async function refreshModels(): Promise<void> {
	const { settings } = useSettingsState();
	const selectedId = settings.value?.selected_integration;
	if (!selectedId || !settings.value?.integrations[selectedId]) {
		modelsRequestId++;
		availableModels.value = [];
		modelsFallbackReason.value = null;
		modelsLoading.value = false;
		return;
	}

	const requestId = ++modelsRequestId;
	modelsLoading.value = true;
	modelsFallbackReason.value = null;
	try {
		const choices = await getAiProviderRuntime().listModels();
		if (requestId !== modelsRequestId) {
			return;
		}
		availableModels.value = choices.models;
		modelsFallbackReason.value = choices.reason ?? null;
	} catch (err) {
		if (requestId !== modelsRequestId) {
			return;
		}
		const fallbackModel = settings.value?.integrations[selectedId]?.model;
		availableModels.value = fallbackModel ? [fallbackModel] : [];
		modelsFallbackReason.value = toErrorMessage(err);
	} finally {
		if (requestId === modelsRequestId) {
			modelsLoading.value = false;
		}
	}
}

function ensureModelsWatcher(): void {
	if (modelsWatcherStarted) {
		return;
	}
	modelsWatcherStarted = true;
	const { settings } = useSettingsState();
	watch(
		() => settings.value?.selected_integration,
		() => {
			availableModels.value = [];
			modelsFallbackReason.value = null;
			void refreshModels();
		},
		{ immediate: true },
	);
}

/** Refreshes whether each integration's `api_key_ref` has a stored secret. */
export async function refreshIntegrationSecrets(): Promise<void> {
	const { settings } = useSettingsState();
	const integrations = settings.value?.integrations ?? {};
	const refs = [...new Set(Object.values(integrations).map((item) => item.api_key_ref).filter(Boolean))];
	const runtime = getAiProviderRuntime();
	const entries = await Promise.all(
		refs.map(async (refName) => [refName, await runtime.hasSecret(refName)] as const),
	);
	configuredSecrets.value = Object.fromEntries(entries);
}

function normalizeRunner(
	input: Integration['runner'],
): { value?: Integration['runner']; error?: string } {
	if (!input) {
		return {};
	}
	const next: NonNullable<Integration['runner']> = {};
	if (input.max_iterations !== undefined) {
		if (!Number.isInteger(input.max_iterations) || input.max_iterations <= 0) {
			return { error: 'Runner max iterations must be a positive integer.' };
		}
		next.max_iterations = input.max_iterations;
	}
	if (input.timeout_ms !== undefined) {
		if (!Number.isInteger(input.timeout_ms) || input.timeout_ms <= 0) {
			return { error: 'Runner timeout (ms) must be a positive integer.' };
		}
		next.timeout_ms = input.timeout_ms;
	}
	return Object.keys(next).length > 0 ? { value: next } : {};
}

function normalizeIntegration(
	input: Integration,
): { value?: Integration; error?: string } {
	const base_url = input.base_url.trim();
	const api_key_ref = input.api_key_ref.trim();
	const model = input.model.trim();
	const backend = input.backend;

	if (!model || (!isKeylessLlmBackend(backend) && !api_key_ref)) {
		return { error: 'API key reference and model are required.' };
	}

	const normalizedRunner = normalizeRunner(input.runner);
	if (normalizedRunner.error) {
		return { error: normalizedRunner.error };
	}

	return {
		value: {
			base_url,
			api_key_ref,
			model,
			...(backend ? { backend } : {}),
			...(normalizedRunner.value ? { runner: normalizedRunner.value } : {}),
		},
	};
}

/** Selects an existing AI integration and persists the selection in app settings. */
export async function selectIntegration(id: string): Promise<boolean> {
	const ok = await runner.run(async () => {
		const { settings } = useSettingsState();
		const current = settings.value;
		if (!current || !current.integrations[id]) {
			throw new Error(`Integration "${id}" not found.`);
		}
		if (current.selected_integration === id) {
			return true;
		}
		return saveAppSettings({
			...current,
			selected_integration: id,
		});
	});
	return ok ?? false;
}

/** Sets the active model for the currently selected AI integration. */
export async function setIntegrationModel(model: string): Promise<boolean> {
	const ok = await runner.run(async () => {
		const { settings } = useSettingsState();
		const current = settings.value;
		if (!current) {
			throw new Error('App settings are not loaded.');
		}
		const updated = AppSettings.setModel(current, model);
		const saved = await saveAppSettings(updated);
		if (saved && !availableModels.value.includes(model.trim())) {
			availableModels.value = [...availableModels.value, model.trim()];
		}
		return saved;
	});
	return ok ?? false;
}

/** Adds a new AI integration to app settings and optionally selects it. */
export async function addIntegration(input: NewIntegrationInput): Promise<boolean> {
	const id = input.id.trim();
	if (!id) {
		runner.setError('Integration ID is required.');
		return false;
	}

	const normalized = normalizeIntegration(input);
	if (normalized.error || !normalized.value) {
		runner.setError(normalized.error ?? 'Invalid integration settings.');
		return false;
	}
	const isAllowedInBrowser =
		normalized.value.backend === 'in-browser' ||
		(normalized.value.backend === 'cloud-demo' && isCloudDemoAvailable());
	if (!supportsByokIntegrations() && (!isAllowedInBrowser || input.apiKey?.trim())) {
		runner.setError('Remote HTTP/BYOK integrations are only supported in the desktop app.');
		return false;
	}

	const { settings } = useSettingsState();
	const current: AppConfig = settings.value ?? emptyAppConfig();
	if (current.integrations[id]) {
		runner.setError(`Integration "${id}" already exists.`);
		return false;
	}

	const shouldSelect = input.select ?? !current.selected_integration;
	const updated: AppConfig = {
		...current,
		integrations: {
			...current.integrations,
			[id]: normalized.value,
		},
		selected_integration: shouldSelect ? id : current.selected_integration,
	};

	const ok = await runner.run(async () => {
		const trimmedKey = input.apiKey?.trim();
		if (trimmedKey) {
			await getAiProviderRuntime().setSecret(normalized.value!.api_key_ref, trimmedKey);
		}
		const saved = await saveAppSettings(updated);
		if (saved) {
			await refreshIntegrationSecrets();
		}
		return saved;
	});
	return ok ?? false;
}

/** Updates an existing AI integration in app settings. */
export async function updateIntegration(
	id: string,
	next: IntegrationPayload,
): Promise<boolean> {
	const { settings } = useSettingsState();
	const current = settings.value;
	if (!current || !current.integrations[id]) {
		runner.setError(`Integration "${id}" not found.`);
		return false;
	}

	const normalized = normalizeIntegration(next);
	if (normalized.error || !normalized.value) {
		runner.setError(normalized.error ?? 'Invalid integration settings.');
		return false;
	}
	const isAllowedInBrowser =
		normalized.value.backend === 'in-browser' ||
		(normalized.value.backend === 'cloud-demo' && isCloudDemoAvailable());
	if (!supportsByokIntegrations() && (!isAllowedInBrowser || next.apiKey?.trim())) {
		runner.setError('Remote HTTP/BYOK integrations are only supported in the desktop app.');
		return false;
	}

	const ok = await runner.run(async () => {
		const trimmedKey = next.apiKey?.trim();
		if (trimmedKey) {
			await getAiProviderRuntime().setSecret(normalized.value!.api_key_ref, trimmedKey);
		}
		const saved = await saveAppSettings({
			...current,
			integrations: {
				...current.integrations,
				[id]: normalized.value!,
			},
		});
		if (saved) {
			await refreshIntegrationSecrets();
		}
		return saved;
	});
	return ok ?? false;
}

/** Removes an AI integration from app settings and updates selection if needed. */
export async function removeIntegration(id: string): Promise<boolean> {
	const { settings } = useSettingsState();
	const current = settings.value;
	if (!current || !current.integrations[id]) {
		return false;
	}

	const { [id]: removed, ...remaining } = current.integrations;
	const nextSelected =
		current.selected_integration === id
			? Object.keys(remaining)[0] ?? undefined
			: current.selected_integration;

	const ok = await runner.run(async () => {
		const saved = await saveAppSettings({
			...current,
			integrations: remaining,
			selected_integration: nextSelected,
		});
		if (saved) {
			const stillReferenced = Object.values(remaining).some(
				(item) => item.api_key_ref === removed.api_key_ref,
			);
			if (!stillReferenced && removed.api_key_ref) {
				await getAiProviderRuntime()
					.deleteSecret(removed.api_key_ref)
					.catch(() => undefined);
			}
			await refreshIntegrationSecrets();
		}
		return saved;
	});
	return ok ?? false;
}

/** Exposes reactive AI integration state and management actions. */
export function useIntegrationState() {
	ensureModelsWatcher();
	const { settings } = useSettingsState();

	return {
		integrations: computed(() => settings.value?.integrations ?? {}),
		selectedIntegrationId: computed(() => settings.value?.selected_integration ?? null),
		selectedModel: computed(() => {
			const id = settings.value?.selected_integration;
			return id ? (settings.value?.integrations[id]?.model ?? '') : '';
		}),
		availableModels: readonly(availableModels),
		modelsLoading: readonly(modelsLoading),
		modelsFallbackReason: readonly(modelsFallbackReason),
		configuredSecrets: readonly(configuredSecrets),
		loading: computed(() => runner.status.loading),
		error: computed(() => runner.status.error),
		selectIntegration,
		setIntegrationModel,
		refreshModels,
		addIntegration,
		updateIntegration,
		removeIntegration,
		refreshIntegrationSecrets,
	};
}
