<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { Integration } from '@core/config/app-config.js';
import {
	DEFAULT_LLM_BACKEND,
	isKeylessLlmBackend,
	LLM_BACKENDS,
	type LlmBackend,
} from '@core/llm/backend.js';
import { CLOUD_DEMO_MODEL_PRESETS } from '@core/llm/cloud-demo.js';
import { LOCAL_MODEL_PRESETS } from '@core/llm/local/client.js';
import { isCloudDemoAvailable } from '@/services/cloudDemo.js';
import { supportsByokIntegrations } from '@/services/platform.js';
import type { IntegrationPayload, NewIntegrationInput } from '@/state/integrationState.js';
import UiButton from '@/components/ui/UiButton.vue';
import UiSelect from '@/components/ui/UiSelect.vue';

const props = withDefaults(
	defineProps<{
		mode: 'add' | 'edit';
		integrationId?: string;
		initialValue?: Integration | null;
		hasExistingKey?: boolean;
		loading: boolean;
	}>(),
	{
		integrationId: '',
		initialValue: null,
		hasExistingKey: false,
	},
);

const emit = defineEmits<{
	add: [payload: NewIntegrationInput];
	save: [payload: IntegrationPayload];
	cancel: [];
}>();

const allowByok = supportsByokIntegrations();
const allowCloudDemo = isCloudDemoAvailable();
const availableBackends = computed<readonly LlmBackend[]>(() => {
	if (allowByok) {
		return LLM_BACKENDS.filter((item) => item !== 'cloud-demo');
	}
	return allowCloudDemo ? ['in-browser', 'cloud-demo'] : ['in-browser'];
});
const defaultBackend: LlmBackend = allowByok ? DEFAULT_LLM_BACKEND : 'in-browser';

const id = ref('');
const backend = ref<LlmBackend>(defaultBackend);
const baseUrl = ref('');
const apiKeyRef = ref('');
const apiKey = ref('');
const model = ref('');
const maxIterations = ref('');
const timeoutMs = ref('');
const selectAfterAdd = ref(true);
const apiKeyRefTouched = ref(false);

const BACKEND_LABELS: Record<LlmBackend, string> = {
	http: 'Remote provider (HTTP API)',
	'in-browser': 'In browser (WebGPU, no API key)',
	'cloud-demo': 'Cloud Demo AI (Cloudflare Workers AI, no API key)',
};

const CUSTOM_MODEL_OPTION = '__custom__';

const isInBrowser = computed(() => backend.value === 'in-browser');
const isCloudDemo = computed(() => backend.value === 'cloud-demo');
const isKeyless = computed(() => isKeylessLlmBackend(backend.value));

// A model that is not a preset (for example one typed before presets existed) is edited as a custom ID.
const presetModelValue = computed(() =>
	LOCAL_MODEL_PRESETS.some((preset) => preset.id === model.value)
		? model.value
		: CUSTOM_MODEL_OPTION,
);

const cloudDemoPresetValue = computed(() =>
	CLOUD_DEMO_MODEL_PRESETS.some((preset) => preset.id === model.value)
		? model.value
		: (CLOUD_DEMO_MODEL_PRESETS[0]?.id ?? ''),
);

function setPresetModel(value: string): void {
	model.value = value === CUSTOM_MODEL_OPTION ? '' : value;
}

function setCloudDemoModel(value: string): void {
	model.value = value;
}

function setBackend(value: string): void {
	const allowed = availableBackends.value;
	backend.value = allowed.find((option) => option === value) ?? defaultBackend;
	if (isInBrowser.value && !model.value.trim()) {
		model.value = LOCAL_MODEL_PRESETS[0]?.id ?? '';
	} else if (isCloudDemo.value) {
		model.value = CLOUD_DEMO_MODEL_PRESETS[0]?.id ?? '';
	}
}


function resetToAddDefaults(): void {
	id.value = '';
	backend.value = defaultBackend;
	baseUrl.value = '';
	apiKeyRef.value = '';
	apiKey.value = '';
	model.value = defaultBackend === 'in-browser' ? (LOCAL_MODEL_PRESETS[0]?.id ?? '') : '';
	maxIterations.value = '';
	timeoutMs.value = '';
	selectAfterAdd.value = true;
	apiKeyRefTouched.value = false;
}

function syncFromInitial(value: Integration | null | undefined): void {
	if (props.mode === 'add') {
		resetToAddDefaults();
		return;
	}
	id.value = props.integrationId;
	backend.value = value?.backend ?? DEFAULT_LLM_BACKEND;
	baseUrl.value = value?.base_url ?? '';
	apiKeyRef.value = value?.api_key_ref ?? '';
	apiKey.value = '';
	model.value = value?.model ?? '';
	maxIterations.value =
		value?.runner?.max_iterations !== undefined ? String(value.runner.max_iterations) : '';
	timeoutMs.value =
		value?.runner?.timeout_ms !== undefined ? String(value.runner.timeout_ms) : '';
	apiKeyRefTouched.value = true;
}

watch(
	() => [props.mode, props.integrationId, props.initialValue] as const,
	([, , initial]) => {
		syncFromInitial(initial);
	},
	{ immediate: true },
);

watch(id, (nextId) => {
	if (props.mode !== 'add' || apiKeyRefTouched.value) {
		return;
	}
	const trimmed = nextId.trim();
	apiKeyRef.value = trimmed ? `OPENAI_${trimmed.toUpperCase()}_API_KEY` : '';
});

function handleApiKeyRefInput(): void {
	apiKeyRefTouched.value = apiKeyRef.value.trim().length > 0;
}

function parseOptionalPositiveInt(raw: string): number | undefined {
	const trimmed = String(raw ?? '').trim();
	if (!trimmed) {
		return undefined;
	}
	return Number(trimmed);
}

const isValid = computed(() => {
	const hasId = props.mode === 'edit' || id.value.trim().length > 0;
	const hasRequired =
		hasId &&
		(isKeyless.value || apiKeyRef.value.trim().length > 0) &&
		model.value.trim().length > 0;
	if (!hasRequired) {
		return false;
	}
	const parsedIterations = parseOptionalPositiveInt(maxIterations.value);
	if (
		parsedIterations !== undefined &&
		(!Number.isInteger(parsedIterations) || parsedIterations <= 0)
	) {
		return false;
	}
	const parsedTimeout = parseOptionalPositiveInt(timeoutMs.value);
	if (
		parsedTimeout !== undefined &&
		(!Number.isInteger(parsedTimeout) || parsedTimeout <= 0)
	) {
		return false;
	}
	return true;
});

function buildIntegrationPayload(): IntegrationPayload {
	const parsedIterations = parseOptionalPositiveInt(maxIterations.value);
	const parsedTimeout = parseOptionalPositiveInt(timeoutMs.value);
	const runner: NonNullable<Integration['runner']> = {};
	if (parsedIterations !== undefined) {
		runner.max_iterations = parsedIterations;
	}
	if (parsedTimeout !== undefined) {
		runner.timeout_ms = parsedTimeout;
	}
	const trimmedApiKey = apiKey.value.trim();
	// Keyless backends (`in-browser`, `cloud-demo`) have no user endpoint or credential.
	return {
		backend: backend.value,
		base_url: isKeyless.value ? '' : baseUrl.value.trim(),
		api_key_ref: isKeyless.value ? '' : apiKeyRef.value.trim(),
		model: model.value.trim(),
		...(trimmedApiKey && !isKeyless.value ? { apiKey: trimmedApiKey } : {}),
		...(Object.keys(runner).length > 0 ? { runner } : {}),
	};
}

function handleSubmit(): void {
	if (!isValid.value) {
		return;
	}
	const payload = buildIntegrationPayload();
	if (props.mode === 'add') {
		emit('add', {
			id: id.value.trim(),
			...payload,
			select: selectAfterAdd.value,
		});
		resetToAddDefaults();
	} else {
		emit('save', payload);
		apiKey.value = '';
	}
}
</script>

<template>
	<form class="form-grid" @submit.prevent="handleSubmit">
		<label class="field">
			<span>Integration ID</span>
			<input
				v-if="mode === 'add'"
				v-model="id"
				type="text"
				placeholder="e.g. ollama, openrouter"
				required
				:disabled="loading"
			/>
			<input v-else :value="integrationId" type="text" disabled />
		</label>

		<UiSelect
			id="integration-backend"
			label="Backend"
			:model-value="backend"
			:disabled="loading || availableBackends.length <= 1"
			@update:model-value="setBackend"
		>
			<option v-for="option in availableBackends" :key="option" :value="option">
				{{ BACKEND_LABELS[option] }}
			</option>
		</UiSelect>
		<p v-if="!allowByok" class="field-hint">
			{{
				allowCloudDemo
					? 'Browser mode supports local In-Browser AI and the optional shared Cloud Demo AI fallback. Use the desktop app for custom API keys.'
					: 'Browser mode runs in-browser models only. Use the desktop app for external API keys.'
			}}
		</p>

		<UiSelect
			v-if="isInBrowser"
			id="integration-model"
			label="Model"
			:model-value="presetModelValue"
			:disabled="loading"
			@update:model-value="setPresetModel"
		>
			<option v-for="preset in LOCAL_MODEL_PRESETS" :key="preset.id" :value="preset.id">
				{{ preset.label }}
			</option>
			<option :value="CUSTOM_MODEL_OPTION">Custom model ID…</option>
		</UiSelect>

		<UiSelect
			v-else-if="isCloudDemo"
			id="integration-cloud-demo-model"
			label="Model"
			:model-value="cloudDemoPresetValue"
			:disabled="loading"
			@update:model-value="setCloudDemoModel"
		>
			<option v-for="preset in CLOUD_DEMO_MODEL_PRESETS" :key="preset.id" :value="preset.id">
				{{ preset.label }}
			</option>
		</UiSelect>

		<label v-if="(!isKeyless) || (isInBrowser && presetModelValue === CUSTOM_MODEL_OPTION)" class="field">
			<span>{{ isInBrowser ? 'Custom model ID' : 'Model' }}</span>
			<input
				v-model="model"
				type="text"
				:placeholder="isInBrowser ? 'e.g. onnx-community/Qwen3-0.6B-ONNX' : 'e.g. gemma4:e2b'"
				required
				:disabled="loading"
			/>
		</label>

		<label v-if="!isKeyless" class="field full-width">
			<span>Base URL (optional)</span>
			<input
				v-model="baseUrl"
				type="text"
				placeholder="e.g. http://localhost:11434/v1"
				:disabled="loading"
			/>
		</label>

		<label v-if="!isKeyless" class="field full-width">
			<span>API Key Credential Ref</span>
			<input
				v-model="apiKeyRef"
				type="text"
				placeholder="e.g. OPENAI_OLLAMA_API_KEY"
				required
				:disabled="loading"
				@input="handleApiKeyRefInput"
			/>
			<small class="field-hint">
				Keychain or environment variable name — secrets are stored securely, never in plain text.
			</small>
		</label>

		<label v-if="!isKeyless" class="field full-width">
			<span>API Key (stored in system keychain)</span>
			<input
				v-model="apiKey"
				type="password"
				autocomplete="off"
				:placeholder="
					mode === 'edit' && hasExistingKey
						? 'Saved in keychain — leave blank to keep existing key'
						: 'Enter API key (optional if set in environment)'
				"
				:disabled="loading"
			/>
		</label>

		<label class="field">
			<span>Max Agent Steps (optional)</span>
			<input
				v-model="maxIterations"
				type="number"
				min="1"
				step="1"
				placeholder="e.g. 6"
				:disabled="loading"
			/>
		</label>

		<label class="field">
			<span>Timeout (ms, optional)</span>
			<input
				v-model="timeoutMs"
				type="number"
				min="1"
				step="1"
				placeholder="e.g. 120000"
				:disabled="loading"
			/>
		</label>

		<label v-if="mode === 'add'" class="checkbox-field full-width">
			<input v-model="selectAfterAdd" type="checkbox" :disabled="loading" />
			<span>Select this integration after adding</span>
		</label>

		<div class="actions full-width">
			<UiButton
				type="submit"
				variant="primary"
				:label="
					loading
						? 'Saving...'
						: mode === 'add'
							? 'Add Integration'
							: 'Save Changes'
				"
				:disabled="loading || !isValid"
			/>
			<UiButton
				v-if="mode === 'edit'"
				variant="secondary"
				label="Cancel"
				:disabled="loading"
				@click="emit('cancel')"
			/>
		</div>
	</form>
</template>

<style scoped>
.form-grid {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(min(220px, 100%), 1fr));
	gap: 0.85rem;
}

.field {
	display: flex;
	flex-direction: column;
	gap: 0.3rem;
	font-size: 0.85rem;
	min-width: 0;
}

.field span {
	color: var(--text-h);
	font-weight: 500;
}

.field input {
	width: 100%;
	min-width: 0;
	box-sizing: border-box;
	padding: 0.45rem 0.65rem;
	border-radius: var(--radius-md);
	border: 1px solid color-mix(in srgb, var(--border) 75%, rgba(148, 163, 184, 0.35));
	background: color-mix(in srgb, var(--code-bg) 92%, white 8%);
	color: var(--text-h);
	font: inherit;
	font-size: 0.9rem;
}

.field input:disabled {
	opacity: 0.65;
}

.field input:focus {
	outline: 2px solid var(--accent);
	outline-offset: 1px;
}

.field-hint {
	font-size: 0.78rem;
	opacity: 0.8;
}

.full-width {
	grid-column: 1 / -1;
}

.checkbox-field {
	display: flex;
	align-items: center;
	gap: 0.5rem;
	font-size: 0.85rem;
	color: var(--text-h);
}

.actions {
	display: flex;
	flex-wrap: wrap;
	gap: 0.5rem;
	justify-content: flex-start;
}

button {
	padding: 0.45rem 0.85rem;
	border-radius: var(--radius-md);
	border: 1px solid color-mix(in srgb, var(--border) 75%, rgba(148, 163, 184, 0.35));
	background: color-mix(in srgb, var(--code-bg) 92%, white 8%);
	color: var(--text-h);
	font: inherit;
	font-size: 0.88rem;
	cursor: pointer;
}

.btn-primary {
	border-color: var(--accent-border);
	background: var(--accent-bg);
	font-weight: 500;
}

button:hover:not(:disabled) {
	border-color: var(--accent-border);
}

button:disabled {
	opacity: 0.55;
	cursor: default;
}
</style>
