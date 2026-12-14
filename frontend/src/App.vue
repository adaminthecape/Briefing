<script setup lang="ts">
import { computed, onMounted, watch } from 'vue';
import AppSidebar from '@/components/sidebar/AppSidebar.vue';
import BottomNavBar, { type BottomNavBreadcrumbItem } from '@/components/sidebar/BottomNavBar.vue';
import DemoScreenshotButton from '@/components/common/DemoScreenshotButton.vue';
import EasyAiSetupModal from '@/components/common/EasyAiSetupModal.vue';
import EasyVoiceSetupModal from '@/components/common/EasyVoiceSetupModal.vue';
import { isAnyTtsSupported } from '@/services/tts.js';
import { useEasyVoiceSetupState } from '@/state/easyVoiceSetupState.js';
import UiAppShell from '@/components/ui/UiAppShell.vue';
import { APP_META } from '@/config/appMeta.js';
import { getCloudDemoConfig } from '@/services/cloudDemo.js';
import { buildScreenshotLocationName, isDemoScreenshotEnabled } from '@/services/screenshot.js';
import { useAppState } from '@/state/appState.js';
import { useEasySetupState } from '@/state/easySetupState.js';
import { useNavigationHistory } from '@/state/navigationHistory.js';
import { useNavigationState, type ActiveView } from '@/state/navigationState.js';
import { useSidebarShellState } from '@/state/sidebarShellState.js';
import { useThemeState } from '@/state/themeState.js';
import { useVoiceState } from '@/state/voiceState.js';
import { useWelcomeState } from '@/state/welcomeState.js';
import BriefingView from '@/views/BriefingView.vue';
import ChatView from '@/views/ChatView.vue';
import HomeView from '@/views/HomeView.vue';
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
const { selectedVoice, voiceOptions, setSelectedVoice, initVoiceFromConfig } = useVoiceState();
const { showWelcome, dismissWelcomeOnce, completeWelcome } = useWelcomeState();
const {
	isOpen: easySetupOpen,
	openEasySetup,
	closeEasySetup,
} = useEasySetupState();
const {
	isOpen: easyVoiceSetupOpen,
	openEasyVoiceSetup,
	closeEasyVoiceSetup,
} = useEasyVoiceSetupState();
const ttsSupported = isAnyTtsSupported();

const VIEW_LABELS: Record<ActiveView, { label: string; icon: BottomNavBreadcrumbItem['icon'] }> = {
	briefing: { label: 'Audio Briefing', icon: 'volume-high' },
	home: { label: 'Home', icon: 'file' },
	chat: { label: 'AI Chat', icon: 'ai' },
	'voice-test': { label: 'Voice Test', icon: 'volume-high' },
	settings: { label: 'Settings', icon: 'cog' },
};

const breadcrumbs = computed<BottomNavBreadcrumbItem[]>(() => {
	const current = VIEW_LABELS[activeView.value];
	const items: BottomNavBreadcrumbItem[] = [
		{
			id: 'briefing',
			label: APP_META.name,
			icon: 'volume-high',
			clickable: activeView.value !== 'briefing',
			active: activeView.value === 'briefing',
		},
	];
	if (activeView.value !== 'briefing') {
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
const cloudDemoConfig = getCloudDemoConfig();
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
	navigateTo('briefing');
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

async function handleEnableCloudDemoIntegration(model: string): Promise<void> {
	const existing = Object.entries(appState.integrations).find(
		([, item]) => item.backend === 'cloud-demo',
	);
	if (existing) {
		await selectIntegration(existing[0]);
		return;
	}
	await addIntegration({
		id: 'cloud-demo',
		backend: 'cloud-demo',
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
	void initVoiceFromConfig();
});
</script>

<template>
	<WelcomeView
		v-if="showWelcome"
		:app-name="APP_META.name"
		:logo-src="APP_META.logoSrc"
		:logo-alt="APP_META.logoAlt"
		@hide-once="dismissWelcomeOnce"
		@hide-forever="completeWelcome"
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
				:selected-voice="selectedVoice"
				:voice-options="voiceOptions"
				@close="closeSidebar"
				@navigate="handleNavigate"
				@select-integration="(id) => void selectIntegration(id)"
				@select-model="(model) => void setIntegrationModel(model)"
				@select-voice="setSelectedVoice"
				@refresh-models="() => void refreshModels()"
				@open-easy-setup="openEasySetup"
				@open-easy-voice-setup="openEasyVoiceSetup"
			/>
		</template>

		<BriefingView v-if="activeView === 'briefing'" />
		<HomeView
			v-else-if="activeView === 'home'"
			@navigate="handleNavigate"
		/>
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
				:cloud-demo-available="Boolean(cloudDemoConfig)"
				:cloud-demo-default-model="cloudDemoConfig?.defaultModel"
				@close="closeEasySetup"
				@select-integration="(id) => void selectIntegration(id)"
				@select-model="(model) => void setIntegrationModel(model)"
				@add-in-browser="(model) => void handleAddInBrowserIntegration(model)"
				@enable-cloud-demo="(model) => void handleEnableCloudDemoIntegration(model)"
			/>
			<EasyVoiceSetupModal
				:open="easyVoiceSetupOpen"
				:selected-voice="selectedVoice"
				:options="voiceOptions"
				:tts-supported="ttsSupported"
				@close="closeEasyVoiceSetup"
				@select-voice="setSelectedVoice"
				@open-advanced-test="handleNavigate('voice-test')"
			/>
			<DemoScreenshotButton
				v-if="showDemoScreenshot"
				:location-name="screenshotLocationName"
			/>
		</template>
	</UiAppShell>
</template>
