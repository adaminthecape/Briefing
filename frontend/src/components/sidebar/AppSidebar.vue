<script setup lang="ts">
import type { Integration } from '@core/config/app-config.js';
import type { ModelLoadStatus } from '@core/llm/local/model-load.js';
import type { ActiveView } from '@/state/navigationState.js';
import { APP_META } from '@/config/appMeta.js';
import AppIcon from '@/components/common/AppIcon.vue';
import SidebarAiPicker from '@/components/sidebar/SidebarAiPicker.vue';
import SidebarModelLoad from '@/components/sidebar/SidebarModelLoad.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiSidebarDrawer from '@/components/ui/UiSidebarDrawer.vue';
import type { AppIconName } from '@/services/icons.js';

withDefaults(
	defineProps<{
		open: boolean;
		persistent?: boolean;
		activeView: ActiveView;
		integrations?: Record<string, Integration>;
		selectedIntegrationId?: string | null;
		selectedModel?: string;
		availableModels?: readonly string[];
		modelsLoading?: boolean;
		modelsFallbackReason?: string | null;
		aiSelectionDisabled?: boolean;
		modelLoad?: ModelLoadStatus;
	}>(),
	{
		persistent: false,
		integrations: () => ({}),
		selectedIntegrationId: null,
		selectedModel: '',
		availableModels: () => [],
		modelsLoading: false,
		modelsFallbackReason: null,
		aiSelectionDisabled: false,
	},
);

const emit = defineEmits<{
	close: [];
	navigate: [view: ActiveView];
	selectIntegration: [id: string];
	selectModel: [model: string];
	refreshModels: [];
	openEasySetup: [];
}>();

const navItems: readonly { id: ActiveView; label: string; icon: AppIconName }[] = [
	{ id: 'home', label: 'Templates & History', icon: 'file' },
	{ id: 'library', label: 'Library', icon: 'folder-open' },
	{ id: 'interview', label: 'Mock Interview', icon: 'mic' },
	{ id: 'scorecard', label: 'Scorecard', icon: 'check' },
	{ id: 'chat', label: 'AI Chat', icon: 'ai' },
	{ id: 'voice-test', label: 'Voice Test', icon: 'volume-high' },
];
</script>

<template>
	<UiSidebarDrawer
		:open="open"
		:persistent="persistent"
		aria-label="Application navigation"
		@close="emit('close')"
	>
		<template #header>
			<div class="brand-header">
				<img :src="APP_META.logoSrc" :alt="APP_META.logoAlt" class="brand-logo" />
				<span class="brand-name">{{ APP_META.name }}</span>
			</div>
		</template>

		<nav class="nav-list" aria-label="Primary navigation">
			<button
				v-for="item in navItems"
				:key="item.id"
				type="button"
				class="nav-item"
				:class="{ active: activeView === item.id }"
				@click="emit('navigate', item.id)"
			>
				<AppIcon :name="item.icon" size="sm" />
				<span>{{ item.label }}</span>
			</button>
		</nav>

		<template #footer>
			<div class="sidebar-footer">
				<SidebarModelLoad v-if="modelLoad" :status="modelLoad" />
				<SidebarAiPicker
					:integrations="integrations"
					:selected-integration-id="selectedIntegrationId"
					:selected-model="selectedModel"
					:models="availableModels"
					:models-loading="modelsLoading"
					:models-fallback-reason="modelsFallbackReason"
					:disabled="aiSelectionDisabled"
					@select-integration="(id) => emit('selectIntegration', id)"
					@select-model="(model) => emit('selectModel', model)"
					@refresh-models="emit('refreshModels')"
					@open-easy-setup="emit('openEasySetup')"
				/>
				<UiButton
					variant="secondary"
					size="sm"
					icon="cog"
					label="Settings"
					block
					:active="activeView === 'settings'"
					class="settings-link"
					@click="emit('navigate', 'settings')"
				/>
			</div>
		</template>
	</UiSidebarDrawer>
</template>

<style scoped>
.brand-header {
	display: flex;
	align-items: center;
	gap: var(--space-sm);
}

.brand-logo {
	width: 1.5rem;
	height: 1.5rem;
	object-fit: contain;
}

.brand-name {
	font-family: var(--heading);
	font-weight: 600;
	font-size: 1rem;
	color: var(--text-h);
}

.nav-list {
	display: flex;
	flex-direction: column;
	gap: 0.25rem;
}

.nav-item {
	display: flex;
	align-items: center;
	gap: var(--space-sm);
	width: 100%;
	padding: 0.55rem 0.75rem;
	border: 1px solid transparent;
	border-radius: var(--radius-md);
	background: transparent;
	color: var(--text);
	font-family: var(--sans);
	font-size: 0.9rem;
	text-align: left;
	cursor: pointer;
	transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease;
}

.nav-item:hover {
	background: var(--accent-bg);
}

.nav-item.active {
	background: var(--accent-bg);
	border-color: var(--accent-border);
	color: var(--text-h);
	font-weight: 600;
}

.sidebar-footer {
	display: flex;
	flex-direction: column;
	gap: var(--space-sm);
}

.settings-link {
	background: transparent;
	color: var(--text-h);
	font-weight: 500;
	margin-top: -6px;
}

.settings-link:hover,
.settings-link.active {
	border-color: var(--accent-border);
	background: var(--accent-bg);
}
</style>
