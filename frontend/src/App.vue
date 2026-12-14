<script setup lang="ts">
import { computed, onMounted, watch } from 'vue';
import AppSidebar from '@/components/sidebar/AppSidebar.vue';
import BottomNavBar, { type BottomNavBreadcrumbItem } from '@/components/sidebar/BottomNavBar.vue';
import DemoScreenshotButton from '@/components/common/DemoScreenshotButton.vue';
import EasyAiSetupModal from '@/components/common/EasyAiSetupModal.vue';
import UiAppShell from '@/components/ui/UiAppShell.vue';
import { APP_META } from '@/config/appMeta.js';
import { buildScreenshotLocationName, isDemoScreenshotEnabled } from '@/services/screenshot.js';
import { useAppState } from '@/state/appState.js';
import { useEasySetupState } from '@/state/easySetupState.js';
import { useNavigationHistory } from '@/state/navigationHistory.js';
import { useNavigationState, type ActiveView } from '@/state/navigationState.js';
import { useSidebarShellState } from '@/state/sidebarShellState.js';
import { useThemeState } from '@/state/themeState.js';
import { useWelcomeState } from '@/state/welcomeState.js';
import ChatView from '@/views/ChatView.vue';
import HomeView from '@/views/HomeView.vue';
import InterviewView from '@/views/InterviewView.vue';
import LibraryView from '@/views/LibraryView.vue';
import ScorecardView from '@/views/ScorecardView.vue';
import SettingsView from '@/views/SettingsView.vue';
import VoiceModelTestView from '@/views/VoiceModelTestView.vue';
import WelcomeView from '@/views/WelcomeView.vue';

const { activeView, navigateTo, restoreNavigationState } = useNavigationState();
const { entries: historyEntries, recordLocation, popBack, jumpToHistoryIndex } =
	useNavigationHistory();
const {
	state: appState,
	initializeAppState,
	selectIntegration,
	addIntegration,
	setIntegrationModel,
	refreshModels,
} = useAppState();
const {
	isOpen: sidebarOpen,
	isPersistentMode: persistentSidebar,
	openSidebar,
	closeSidebar,
} = useSidebarShellState();
useThemeState();
const { showWelcome, completeWelcome } = useWelcomeState();
const {
	isOpen: easySetupOpen,
	openEasySetup,
	closeEasySetup,
} = useEasySetupState();

const VIEW_LABELS: Record<ActiveView, { label: string; icon: BottomNavBreadcrumbItem['icon'] }> = {
	home: { label: 'Home', icon: 'file' },
	library: { label: 'Library', icon: 'folder-open' },
	interview: { label: 'Mock Interview', icon: 'mic' },
	scorecard: { label: 'Scorecard', icon: 'check' },
	chat: { label: 'AI Chat', icon: 'ai' },
	'voice-test': { label: 'Voice Test', icon: 'volume-high' },
	settings: { label: 'Settings', icon: 'cog' },
};

const breadcrumbs = computed<BottomNavBreadcrumbItem[]>(() => {
	const current = VIEW_LABELS[activeView.value];
	const items: BottomNavBreadcrumbItem[] = [
		{
			id: 'home',
			label: APP_META.name,
			icon: 'file',
			clickable: activeView.value !== 'home',
			active: activeView.value === 'home',
		},
	];
	if (activeView.value !== 'home') {
		items.push({
			id: activeView.value,
			label: current.label,
			icon: current.icon,
			clickable: false,
			active: true,
		});
	}
	return items;
});

const showDemoScreenshot = isDemoScreenshotEnabled();
const screenshotLocationName = computed(() =>
	buildScreenshotLocationName(breadcrumbs.value, activeView.value),
);

function handleNavigate(view: ActiveView): void {
	navigateTo(view);
	if (!persistentSidebar.value) {
		closeSidebar();
	}
}

function handleBack(): void {
	const prev = popBack();
	if (prev) {
		restoreNavigationState(prev.snapshot);
		return;
	}
	navigateTo('home');
}

function handleSelectHistory(index: number): void {
	const entry = jumpToHistoryIndex(index);
	if (entry) {
		restoreNavigationState(entry.snapshot);
	}
}

async function handleAddInBrowserIntegration(model: string): Promise<void> {
	let id = 'in-browser';
	if (appState.integrations[id]) {
		let suffix = 2;
		while (appState.integrations[`in-browser-${suffix}`]) {
			suffix += 1;
		}
		id = `in-browser-${suffix}`;
	}
	await addIntegration({
		id,
		backend: 'in-browser',
		base_url: '',
		api_key_ref: '',
		model,
		select: true,
	});
}

watch(
	activeView,
	(view) => {
		const meta = VIEW_LABELS[view];
		recordLocation({
			description: meta.label,
			icon: meta.icon,
			snapshot: { key: view, view },
		});
	},
	{ immediate: true },
);

onMounted(() => {
	void initializeAppState();
});
</script>

<template>
	<WelcomeView
		v-if="showWelcome"
		:app-name="APP_META.name"
		:logo-src="APP_META.logoSrc"
		:logo-alt="APP_META.logoAlt"
		@get-started="completeWelcome"
	/>
	<UiAppShell v-else :persistent-sidebar="persistentSidebar">
		<template #sidebar>
			<AppSidebar
				:open="sidebarOpen"
				:persistent="persistentSidebar"
				:active-view="activeView"
				:integrations="appState.integrations"
				:selected-integration-id="appState.selectedIntegrationId"
				:selected-model="appState.selectedModel"
				:available-models="appState.availableModels"
				:models-loading="appState.modelsLoading"
				:models-fallback-reason="appState.modelsFallbackReason"
				:ai-selection-disabled="appState.loading"
				:model-load="appState.modelLoad"
				@close="closeSidebar"
				@navigate="handleNavigate"
				@select-integration="(id) => void selectIntegration(id)"
				@select-model="(model) => void setIntegrationModel(model)"
				@refresh-models="() => void refreshModels()"
				@open-easy-setup="openEasySetup"
			/>
		</template>

		<HomeView
			v-if="activeView === 'home'"
			:selected-integration-id="appState.selectedIntegrationId"
			:selected-model="appState.selectedModel"
			@navigate="handleNavigate"
		/>
		<LibraryView
			v-else-if="activeView === 'library'"
			:selected-model="appState.selectedModel"
		/>
		<InterviewView v-else-if="activeView === 'interview'" />
		<ScorecardView v-else-if="activeView === 'scorecard'" />
		<ChatView v-else-if="activeView === 'chat'" />
		<VoiceModelTestView
			v-else-if="activeView === 'voice-test'"
			@back="handleBack"
		/>
		<SettingsView
			v-else-if="activeView === 'settings'"
			@back="handleBack"
		/>

		<template #bottom-bar>
			<BottomNavBar
				:show-menu-button="!persistentSidebar || !sidebarOpen"
				:breadcrumbs="breadcrumbs"
				:history-entries="historyEntries"
				@open-menu="openSidebar"
				@select-crumb="(id) => handleNavigate(id as ActiveView)"
				@back="handleBack"
				@select-history="handleSelectHistory"
			/>
		</template>

		<template #overlays>
			<EasyAiSetupModal
				:open="easySetupOpen"
				:integrations="appState.integrations"
				:selected-integration-id="appState.selectedIntegrationId"
				:selected-model="appState.selectedModel"
				:disabled="appState.loading"
				@close="closeEasySetup"
				@select-integration="(id) => void selectIntegration(id)"
				@select-model="(model) => void setIntegrationModel(model)"
				@add-in-browser="(model) => void handleAddInBrowserIntegration(model)"
			/>
			<DemoScreenshotButton
				v-if="showDemoScreenshot"
				:location-name="screenshotLocationName"
			/>
		</template>
	</UiAppShell>
</template>
