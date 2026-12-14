<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import type { Integration } from '@core/config/app-config.js';
import AppIcon from '@/components/common/AppIcon.vue';
import UiButton from '@/components/ui/UiButton.vue';

const props = withDefaults(
	defineProps<{
		integrations: Record<string, Integration>;
		selectedIntegrationId: string | null;
		selectedModel: string;
		models: readonly string[];
		modelsLoading?: boolean;
		modelsFallbackReason?: string | null;
		disabled?: boolean;
		placeholder?: string;
		ariaLabel?: string;
		placement?: 'up' | 'down';
		showRefresh?: boolean;
		showEasySetup?: boolean;
	}>(),
	{
		modelsLoading: false,
		modelsFallbackReason: null,
		disabled: false,
		placeholder: 'Select AI model...',
		ariaLabel: 'AI model selection',
		placement: 'down',
		showRefresh: true,
		showEasySetup: false,
	},
);

const emit = defineEmits<{
	selectIntegration: [id: string];
	selectModel: [model: string];
	refreshModels: [];
	openEasySetup: [];
}>();

const open = ref(false);
const rootRef = ref<HTMLElement | null>(null);

const integrationEntries = computed(() => Object.entries(props.integrations));

const modelOptions = computed(() => {
	const list = [...props.models];
	if (props.selectedModel && !list.includes(props.selectedModel)) {
		list.unshift(props.selectedModel);
	}
	return [...new Set(list)];
});

const refreshTooltip = computed(() =>
	props.modelsFallbackReason
		? `Using fallback models (${props.modelsFallbackReason}). Click to retry.`
		: 'Refresh available models',
);

function toggleOpen(): void {
	if (props.disabled || integrationEntries.value.length === 0) {
		return;
	}
	open.value = !open.value;
}

function close(): void {
	open.value = false;
}

function handleIntegrationClick(id: string): void {
	if (props.disabled) {
		return;
	}
	if (id !== props.selectedIntegrationId) {
		emit('selectIntegration', id);
	}
}

function handleModelClick(integrationId: string, model: string): void {
	if (props.disabled) {
		return;
	}
	if (integrationId !== props.selectedIntegrationId) {
		emit('selectIntegration', integrationId);
	}
	if (model !== props.selectedModel) {
		emit('selectModel', model);
	}
	close();
}

function handlePointerDown(event: PointerEvent): void {
	if (!open.value) {
		return;
	}
	const target = event.target;
	if (target instanceof Node && rootRef.value && !rootRef.value.contains(target)) {
		close();
	}
}

function handleKeydown(event: KeyboardEvent): void {
	if (open.value && event.key === 'Escape') {
		close();
	}
}

onMounted(() => {
	document.addEventListener('pointerdown', handlePointerDown);
	window.addEventListener('keydown', handleKeydown);
});

onUnmounted(() => {
	document.removeEventListener('pointerdown', handlePointerDown);
	window.removeEventListener('keydown', handleKeydown);
});
</script>

<template>
	<div ref="rootRef" class="ai-model-picker" :aria-label="ariaLabel">
		<div class="ai-picker-row">
			<UiButton
				variant="secondary"
				size="xs"
				align="start"
				block
				class="ai-picker-trigger"
				:disabled="disabled || integrationEntries.length === 0"
				:aria-expanded="open"
				aria-haspopup="listbox"
				:aria-label="ariaLabel"
				@click="toggleOpen"
			>
				<AppIcon name="ai" class="trigger-icon" />
				<span v-if="integrationEntries.length === 0" class="trigger-placeholder">
					No integrations
				</span>
				<span v-else-if="selectedIntegrationId" class="trigger-value">
					<span class="trigger-integration">{{ selectedIntegrationId }}</span>
					<span class="trigger-sep" aria-hidden="true">/</span>
					<span class="trigger-model">{{ selectedModel || 'Select model...' }}</span>
				</span>
				<span v-else class="trigger-placeholder">{{ placeholder }}</span>
				<AppIcon
					:name="open ? (placement === 'up' ? 'chevron-down' : 'chevron-up') : placement === 'up' ? 'chevron-up' : 'chevron-down'"
					class="trigger-chevron"
				/>
			</UiButton>

			<UiButton
				v-if="showRefresh"
				variant="ghost"
				size="xs"
				class="refresh-btn"
				:disabled="disabled || modelsLoading || !selectedIntegrationId"
				:tooltip="refreshTooltip"
				:tooltip-position="placement === 'up' ? 'top' : 'bottom'"
				aria-label="Refresh available models"
				@click="emit('refreshModels')"
			>
				<AppIcon name="reset" :class="{ spinning: modelsLoading }" />
			</UiButton>

			<UiButton
				v-if="showEasySetup"
				variant="ghost"
				size="xs"
				class="easy-setup-btn"
				:disabled="disabled"
				tooltip="Easy AI Setup"
				:tooltip-position="placement === 'up' ? 'top' : 'bottom'"
				aria-label="Easy AI Setup"
				@click="emit('openEasySetup')"
			>
				<AppIcon name="generate" />
			</UiButton>
		</div>

		<div
			v-if="open"
			class="ai-picker-panel"
			:class="`placement-${placement}`"
			role="listbox"
			:aria-label="ariaLabel"
		>
			<div v-for="[id, integration] in integrationEntries" :key="id" class="tier-group">
				<button
					type="button"
					class="tier-integration-btn"
					:class="{ active: id === selectedIntegrationId }"
					@click="handleIntegrationClick(id)"
				>
					<AppIcon
						:name="id === selectedIntegrationId ? 'chevron-down' : 'chevron-right'"
						class="tier-chevron"
					/>
					<span class="tier-integration-name">{{ id }}</span>
					<span v-if="id !== selectedIntegrationId" class="tier-integration-default">
						{{ integration.model }}
					</span>
				</button>

				<div v-if="id === selectedIntegrationId" class="tier-models">
					<div v-if="modelsLoading && modelOptions.length === 0" class="tier-note">
						Loading models...
					</div>
					<div v-else-if="modelOptions.length === 0" class="tier-note">
						No models available
					</div>
					<button
						v-for="model in modelOptions"
						v-else
						:key="model"
						type="button"
						role="option"
						:aria-selected="model === selectedModel"
						class="tier-model-btn"
						:class="{ selected: model === selectedModel }"
						@click="handleModelClick(id, model)"
					>
						<span class="tier-model-name">{{ model }}</span>
						<AppIcon v-if="model === selectedModel" name="check" class="tier-check" />
					</button>
				</div>
			</div>
		</div>
	</div>
</template>

<style scoped>
.ai-model-picker {
	position: relative;
	width: 100%;
	min-width: 0;
}

.ai-picker-row {
	display: flex;
	align-items: center;
	gap: var(--space-xs);
	min-width: 0;
}

.ai-picker-trigger {
	flex: 1;
	min-width: 0;
	padding: 0.3rem 0.45rem;
}

.ai-picker-trigger :deep(.ui-btn-label) {
	display: flex;
	align-items: center;
	gap: var(--space-xs);
	width: 100%;
	min-width: 0;
}

.trigger-icon {
	font-size: 0.75rem;
	color: var(--accent);
	flex-shrink: 0;
}

.trigger-value {
	display: flex;
	align-items: center;
	gap: 0.25rem;
	flex: 1;
	min-width: 0;
	overflow: hidden;
	font-size: 0.78rem;
}

.trigger-integration {
	color: var(--text);
	opacity: 0.8;
	flex-shrink: 0;
	max-width: 42%;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.trigger-sep {
	color: var(--text);
	opacity: 0.5;
	flex-shrink: 0;
}

.trigger-model {
	color: var(--text-h);
	font-weight: 500;
	flex: 1;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.trigger-placeholder {
	flex: 1;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
	font-size: 0.78rem;
	color: var(--text);
	opacity: 0.75;
}

.trigger-chevron {
	font-size: 0.65rem;
	color: var(--text);
	opacity: 0.75;
	flex-shrink: 0;
	margin-left: auto;
}

.refresh-btn {
	width: 1.65rem;
	height: 1.65rem;
	padding: 0;
	flex-shrink: 0;
}

.spinning {
	animation: ai-picker-spin 0.9s linear infinite;
}

@keyframes ai-picker-spin {
	from {
		transform: rotate(0deg);
	}
	to {
		transform: rotate(360deg);
	}
}

.ai-picker-panel {
	position: absolute;
	left: 0;
	right: 0;
	z-index: 60;
	max-height: 15rem;
	overflow-y: auto;
	padding: var(--space-xs);
	border: 1px solid var(--border);
	border-radius: var(--radius-md);
	background: var(--code-bg);
	box-shadow: var(--shadow);
	display: flex;
	flex-direction: column;
	gap: 0.2rem;
}

.ai-picker-panel.placement-up {
	bottom: calc(100% + 0.35rem);
}

.ai-picker-panel.placement-down {
	top: calc(100% + 0.35rem);
}

.tier-group {
	display: flex;
	flex-direction: column;
	gap: 0.1rem;
}

.tier-integration-btn {
	display: flex;
	align-items: center;
	gap: 0.35rem;
	width: 100%;
	padding: 0.3rem 0.4rem;
	border: none;
	border-radius: var(--radius-sm);
	background: transparent;
	color: var(--text-h);
	font: inherit;
	font-size: 0.78rem;
	font-weight: 600;
	text-align: left;
	cursor: pointer;
}

.tier-integration-btn:hover,
.tier-integration-btn.active {
	background: var(--accent-bg);
}

.tier-chevron {
	font-size: 0.65rem;
	opacity: 0.75;
	flex-shrink: 0;
}

.tier-integration-name {
	flex: 1;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.tier-integration-default {
	font-size: 0.7rem;
	font-weight: 400;
	color: var(--text);
	opacity: 0.65;
	max-width: 50%;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.tier-models {
	display: flex;
	flex-direction: column;
	gap: 0.08rem;
	margin-left: 0.55rem;
	padding-left: 0.45rem;
	border-left: 1px solid var(--border);
}

.tier-model-btn {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 0.35rem;
	width: 100%;
	padding: 0.25rem 0.4rem;
	border: none;
	border-radius: var(--radius-sm);
	background: transparent;
	color: var(--text);
	font: inherit;
	font-size: 0.76rem;
	text-align: left;
	cursor: pointer;
}

.tier-model-btn:hover {
	background: var(--accent-bg);
	color: var(--text-h);
}

.tier-model-btn.selected {
	background: var(--accent-bg);
	color: var(--text-h);
	font-weight: 500;
}

.tier-model-name {
	flex: 1;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.tier-check {
	font-size: 0.68rem;
	color: var(--accent);
	flex-shrink: 0;
}

.tier-note {
	padding: 0.2rem 0.4rem;
	font-size: 0.74rem;
	color: var(--text);
	opacity: 0.75;
}
</style>
