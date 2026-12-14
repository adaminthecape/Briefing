<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { Integration } from '@core/config/app-config.js';
import AppIcon from '@/components/common/AppIcon.vue';
import UiBadge from '@/components/ui/UiBadge.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiHeading from '@/components/ui/UiHeading.vue';
import UiModal from '@/components/ui/UiModal.vue';
import {
	describeModel,
	evaluateDeviceCapabilities,
	probeBrowserHardware,
	recommendModelsForDevice,
	type DeviceCapabilities,
} from '@/services/modelAdvisor.js';

const props = withDefaults(
	defineProps<{
		open: boolean;
		integrations: Record<string, Integration>;
		selectedIntegrationId: string | null;
		selectedModel: string;
		disabled?: boolean;
	}>(),
	{
		disabled: false,
	},
);

const emit = defineEmits<{
	close: [];
	selectIntegration: [id: string];
	selectModel: [model: string];
	addInBrowser: [model: string];
}>();

const probing = ref(false);
const capabilities = ref<DeviceCapabilities | null>(null);

const activeIntegration = computed(() =>
	props.selectedIntegrationId ? props.integrations[props.selectedIntegrationId] ?? null : null,
);

const inBrowserIntegrationId = computed(() => {
	const entry = Object.entries(props.integrations).find(([, item]) => item.backend === 'in-browser');
	return entry?.[0] ?? null;
});

const isUsingInBrowser = computed(() => activeIntegration.value?.backend === 'in-browser');

const currentModelInfo = computed(() => describeModel(props.selectedModel));

const recommendations = computed(() =>
	capabilities.value ? recommendModelsForDevice(capabilities.value) : [],
);

const recommendedModelId = computed(() => {
	const recommended = recommendations.value.find((item) => item.suitability === 'recommended');
	return recommended?.id ?? 'HuggingFaceTB/SmolLM2-135M-Instruct';
});

async function detectHardware(): Promise<void> {
	probing.value = true;
	try {
		const probe = await probeBrowserHardware();
		capabilities.value = evaluateDeviceCapabilities(probe);
	} finally {
		probing.value = false;
	}
}

watch(
	() => props.open,
	(isOpen) => {
		if (isOpen && !capabilities.value && !probing.value) {
			void detectHardware();
		}
	},
	{ immediate: true },
);

function isModelActive(modelId: string): boolean {
	return isUsingInBrowser.value && props.selectedModel === modelId;
}

function handleChooseModel(modelId: string): void {
	const targetId = inBrowserIntegrationId.value;
	if (!targetId) {
		return;
	}
	if (props.selectedIntegrationId !== targetId) {
		emit('selectIntegration', targetId);
	}
	if (props.selectedModel !== modelId || props.selectedIntegrationId !== targetId) {
		emit('selectModel', modelId);
	}
}
</script>

<template>
	<UiModal
		:open="open"
		title="Easy AI Setup"
		max-width="640px"
		@close="emit('close')"
	>
		<div class="easy-setup-body">
			<UiCard padding="md" accent-color="var(--accent)" class="summary-card">
				<div class="card-header-row">
					<div class="card-title-group">
						<AppIcon name="ai" class="accent-icon" />
						<UiHeading :level="3">Currently Active</UiHeading>
					</div>
					<UiBadge v-if="selectedIntegrationId" variant="accent">
						{{ isUsingInBrowser ? 'In-Browser AI' : selectedIntegrationId }}
					</UiBadge>
				</div>
				<div class="current-model-row">
					<strong class="current-model-name">{{ currentModelInfo.name }}</strong>
					<span v-if="currentModelInfo.sizeGb !== null" class="muted-meta">
						{{ currentModelInfo.sizeLabel }} download
					</span>
				</div>
				<p class="card-copy">{{ currentModelInfo.summary }}</p>
			</UiCard>

			<UiCard padding="md" class="device-card">
				<div class="card-header-row">
					<div class="card-title-group">
						<AppIcon name="bullseye" class="accent-icon" />
						<UiHeading :level="3">Your Device</UiHeading>
					</div>
					<UiButton
						variant="ghost"
						size="xs"
						icon="reset"
						:loading="probing"
						@click="void detectHardware()"
					>
						Re-check
					</UiButton>
				</div>

				<p v-if="probing && !capabilities" class="card-copy">
					Checking browser WebGPU and memory capabilities…
				</p>

				<template v-else-if="capabilities">
					<p class="device-tier-title">{{ capabilities.tierTitle }}</p>
					<p class="card-copy">{{ capabilities.tierDescription }}</p>
					<div class="device-badges">
						<UiBadge :variant="capabilities.webGpuSupported ? 'accent' : 'default'">
							WebGPU: {{ capabilities.webGpuSupported ? 'Supported' : 'Unavailable' }}
						</UiBadge>
						<UiBadge variant="default">
							RAM: {{ capabilities.deviceMemoryGb !== null ? `${capabilities.deviceMemoryGb} GB+` : 'Not reported' }}
						</UiBadge>
						<UiBadge v-if="capabilities.gpuName" variant="default">
							{{ capabilities.gpuName }}
						</UiBadge>
					</div>
				</template>
			</UiCard>

			<section v-if="inBrowserIntegrationId" class="models-section" aria-label="In-browser model options">
				<UiHeading
					:level="3"
					subtitle="Models download once and run privately in your browser."
				>
					Choose a Model
				</UiHeading>

				<div class="model-list">
					<UiCard
						v-for="item in recommendations"
						:key="item.id"
						padding="sm"
						class="model-option-card"
						:class="{ 'is-active': isModelActive(item.id) }"
					>
						<div class="model-option-main">
							<div class="model-option-top">
								<strong class="model-option-name">{{ item.name }}</strong>
								<UiBadge variant="default">{{ item.sizeLabel }}</UiBadge>
								<UiBadge v-if="isModelActive(item.id)" variant="accent">
									Active
								</UiBadge>
								<UiBadge
									v-else-if="item.suitability === 'recommended'"
									variant="accent"
								>
									Recommended
								</UiBadge>
								<span
									v-else-if="item.suitability === 'heavy'"
									class="heavy-tag"
								>
									Heavy for device
								</span>
							</div>
							<p class="model-option-summary">{{ item.summary }}</p>
							<p class="model-option-reason" :class="{ 'is-heavy': item.suitability === 'heavy' }">
								{{ item.reason }}
							</p>
						</div>

						<div class="model-option-action">
							<UiButton
								:variant="item.suitability === 'recommended' && !isModelActive(item.id) ? 'primary' : 'secondary'"
								size="sm"
								:disabled="disabled || isModelActive(item.id)"
								@click="handleChooseModel(item.id)"
							>
								{{ isModelActive(item.id) ? 'Selected' : 'Use Model' }}
							</UiButton>
						</div>
					</UiCard>
				</div>
			</section>

			<UiCard v-else padding="md" class="enable-browser-card">
				<div class="enable-browser-copy">
					<UiHeading :level="3">Built-In Browser AI</UiHeading>
					<p class="card-copy">
						No built-in browser integration is configured yet. Enable it in one click to
						run AI models privately on your device—no API key or server needed.
					</p>
				</div>
				<UiButton
					variant="primary"
					size="sm"
					icon="plus"
					:disabled="disabled"
					@click="emit('addInBrowser', recommendedModelId)"
				>
					Enable In-Browser AI
				</UiButton>
			</UiCard>
		</div>

		<template #footer>
			<UiButton variant="primary" size="sm" @click="emit('close')">
				Done
			</UiButton>
		</template>
	</UiModal>
</template>

<style scoped>
.easy-setup-body {
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
}

.easy-setup-body :deep(.ui-card) {
	box-shadow: none;
	border-color: var(--border);
}

.easy-setup-body :deep(.summary-card) {
	background: color-mix(in srgb, var(--accent-bg) 55%, var(--code-bg));
	border-color: var(--accent-border);
}

.enable-browser-card {
	display: flex;
	align-items: center;
	justify-content: space-between;
	flex-wrap: wrap;
	gap: var(--space-md);
}

.enable-browser-copy {
	flex: 1 1 260px;
	display: flex;
	flex-direction: column;
	gap: var(--space-xs);
}

.card-header-row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: var(--space-sm);
	margin-bottom: var(--space-xs);
}

.card-title-group {
	display: flex;
	align-items: center;
	gap: var(--space-xs);
}

.accent-icon {
	color: var(--accent);
}

.current-model-row {
	display: flex;
	align-items: baseline;
	flex-wrap: wrap;
	gap: var(--space-sm);
	margin-bottom: var(--space-xs);
}

.current-model-name {
	color: var(--text-h);
	font-size: 1rem;
}

.muted-meta {
	font-size: 0.82rem;
	color: color-mix(in srgb, var(--text) 78%, transparent);
}

.device-tier-title {
	margin: 0 0 var(--space-xs);
	font-weight: 600;
	color: var(--text-h);
	font-size: 0.95rem;
}

.card-copy {
	margin: 0;
	font-size: 0.875rem;
	line-height: 1.5;
	color: var(--text);
}

.device-badges {
	display: flex;
	flex-wrap: wrap;
	gap: var(--space-xs);
	margin-top: var(--space-sm);
}

.models-section {
	display: flex;
	flex-direction: column;
	gap: var(--space-sm);
}

.model-list {
	display: flex;
	flex-direction: column;
	gap: var(--space-sm);
}

.model-option-card {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: var(--space-md);
}

.model-option-card.is-active {
	border-color: var(--accent-border);
	background: color-mix(in srgb, var(--accent-bg) 45%, var(--code-bg));
}

.model-option-main {
	display: flex;
	flex-direction: column;
	gap: var(--space-xs);
	min-width: 0;
}

.model-option-top {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: var(--space-xs);
}

.model-option-name {
	color: var(--text-h);
	font-size: 0.92rem;
}

.model-option-summary,
.model-option-reason {
	margin: 0;
	font-size: 0.82rem;
	line-height: 1.4;
	color: var(--text);
}

.model-option-reason.is-heavy,
.heavy-tag {
	color: var(--danger);
	font-size: 0.78rem;
	font-weight: 500;
}

.model-option-action {
	flex-shrink: 0;
}

@media (max-width: 560px) {
	.model-option-card {
		flex-direction: column;
		align-items: stretch;
	}

	.model-option-action {
		display: flex;
		justify-content: flex-end;
	}
}
</style>
