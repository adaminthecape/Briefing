<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import type { ThemeColorKey } from '@core/config/theme.js';
import ErrorBanner from '@/components/common/ErrorBanner.vue';
import { clearAllLocalData } from '@/services/localDataReset.js';
import { isTauriRuntime } from '@/services/platform.js';
import UiButton from '@/components/ui/UiButton.vue';
import UiCategorizedNav from '@/components/ui/UiCategorizedNav.vue';
import UiPageHeader, { type PageHeaderAction } from '@/components/ui/UiPageHeader.vue';
import {
	getAppSettingsCategories,
	getAppSettingsSearchItems,
	type AppSettingsCategoryId,
} from '@/components/settings/appSettingsRegistry.js';
import AiIntegrationsSettingsSection from '@/components/settings/sections/AiIntegrationsSettingsSection.vue';
import SpeechSettingsSection from '@/components/settings/sections/SpeechSettingsSection.vue';
import SyncSettingsSection from '@/components/settings/sections/SyncSettingsSection.vue';
import ThemeSettingsSection from '@/components/settings/sections/ThemeSettingsSection.vue';
import AdvancedSettingsSection from '@/components/settings/sections/AdvancedSettingsSection.vue';
import {
	useAppState,
	type IntegrationPayload,
	type NewIntegrationInput,
} from '@/state/appState.js';
import { openEasySetup } from '@/state/easySetupState.js';
import { openEasyVoiceSetup } from '@/state/easyVoiceSetupState.js';
import { useNavigationState } from '@/state/navigationState.js';
import { useSidebarShellState } from '@/state/sidebarShellState.js';
import { useSttState } from '@/state/sttState.js';
import { useSyncState } from '@/state/syncState.js';
import { useThemeState } from '@/state/themeState.js';

const props = withDefaults(
	defineProps<{
		enabledCategories?: readonly AppSettingsCategoryId[];
		defaultCategory?: AppSettingsCategoryId;
	}>(),
	{
		enabledCategories: undefined,
		defaultCategory: 'theme',
	},
);

const emit = defineEmits<{
	back: [];
}>();

const activeCategory = ref<AppSettingsCategoryId>(
	props.enabledCategories && !props.enabledCategories.includes(props.defaultCategory)
		? (props.enabledCategories[0] ?? 'theme')
		: props.defaultCategory,
);

const {
	state,
	initializeAppState,
	loadAppSettings,
	selectIntegration,
	addIntegration,
	updateIntegration,
	removeIntegration,
	refreshIntegrationSecrets,
} = useAppState();

const { navigateTo } = useNavigationState();
const { persistentSidebarSetting, setPersistentSidebar } = useSidebarShellState();

const {
	state: sttState,
	loadSttSettings,
	setSpeechEnabled,
	selectSttModel,
	startRecording,
	stopAndTranscribe,
	openModelsFolder,
} = useSttState();

const {
	state: syncState,
	refreshSyncSecrets,
	saveSyncConfig,
	runSyncNow,
	generateNewEncryptionKey,
} = useSyncState();
const generatedSyncKey = ref('');

const {
	presets,
	resolvedTheme,
	activePresetName,
	colorOverrides,
	savedThemes,
	saving: themeSaving,
	selectPreset,
	setColorOverride,
	clearColorOverride,
	setRadius,
	setFontFamily,
	setFontSize,
	setPadding,
	resetTheme,
	saveCustomTheme,
	applySavedTheme,
	deleteSavedTheme,
} = useThemeState();

const hasThemeOverrides = computed(() => Object.keys(colorOverrides.value).length > 0);
const isTauri = isTauriRuntime();
const clearingAllData = ref(false);
const clearDataError = ref<string | null>(null);

async function handleClearAllData(): Promise<void> {
	if (clearingAllData.value) return;
	clearDataError.value = null;
	clearingAllData.value = true;
	try {
		await clearAllLocalData({ reloadAfter: true });
	} catch (err) {
		clearingAllData.value = false;
		clearDataError.value =
			err instanceof Error ? err.message : 'Failed to clear local data. Please try again.';
	}
}

const settingsCategories = computed(() =>
	getAppSettingsCategories({ enabledCategories: props.enabledCategories }),
);
const settingsSearchItems = computed(() =>
	getAppSettingsSearchItems({ enabledCategories: props.enabledCategories }),
);

onMounted(() => {
	const load = !state.initialized ? initializeAppState() : loadAppSettings();
	void load.then(() => Promise.all([refreshIntegrationSecrets(), refreshSyncSecrets()]));
	void loadSttSettings();
});

function handleSelectCategory(categoryId: string): void {
	activeCategory.value = categoryId as AppSettingsCategoryId;
}

async function handleSelectIntegration(id: string): Promise<void> {
	await selectIntegration(id);
}

async function handleUpdateIntegration(
	id: string,
	payload: IntegrationPayload,
): Promise<void> {
	await updateIntegration(id, payload);
}

async function handleRemoveIntegration(id: string): Promise<void> {
	await removeIntegration(id);
}

async function handleAddIntegration(payload: NewIntegrationInput): Promise<void> {
	await addIntegration(payload);
}

async function handleToggleSttRecord(): Promise<void> {
	if (sttState.phase === 'recording') {
		await stopAndTranscribe();
	} else {
		await startRecording();
	}
}

async function handleSelectPreset(name: string): Promise<void> {
	await selectPreset(name);
}

async function handleChangeColor(key: ThemeColorKey, value: string): Promise<void> {
	await setColorOverride(key, value);
}

async function handleClearColor(key: ThemeColorKey): Promise<void> {
	await clearColorOverride(key);
}

async function handleResetTheme(): Promise<void> {
	await resetTheme();
}

const headerActions = computed<PageHeaderAction[]>(() => [
	{
		id: 'back',
		label: 'Back',
		icon: 'arrow-left',
		variant: 'secondary',
		onClick: () => emit('back'),
	},
]);
</script>

<template>
	<main class="settings-view">
		<UiPageHeader
			icon="cog"
			title="App Settings"
			:actions="headerActions"
		/>

		<ErrorBanner :message="state.error" />

		<UiCategorizedNav
			:model-value="activeCategory"
			:categories="settingsCategories"
			:search-items="settingsSearchItems"
			search-placeholder="Search settings..."
			empty-search-text="No matching settings options found."
			nav-label="App settings categories"
			@update:model-value="handleSelectCategory"
		>
			<AiIntegrationsSettingsSection
				v-if="activeCategory === 'ai'"
				:integrations="state.integrations"
				:selected-integration-id="state.selectedIntegrationId"
				:configured-secrets="state.configuredSecrets"
				:loading="state.loading"
				:show-queue-link="false"
				@select="handleSelectIntegration"
				@update="handleUpdateIntegration"
				@remove="handleRemoveIntegration"
				@add="handleAddIntegration"
				@open-easy-setup="openEasySetup"
			/>

			<SpeechSettingsSection
				v-else-if="activeCategory === 'speech'"
				:speech-enabled="sttState.speechEnabled"
				:selected-model="sttState.selectedModel"
				:models="sttState.models"
				:phase="sttState.phase"
				:loading="sttState.loading"
				:error="sttState.error"
				:last-transcript="sttState.lastTranscript"
				@toggle-speech="setSpeechEnabled"
				@select-model="selectSttModel"
				@reload="loadSttSettings"
				@open-folder="openModelsFolder"
				@toggle-test-record="handleToggleSttRecord"
				@open-easy-voice-setup="openEasyVoiceSetup"
			/>

			<SyncSettingsSection
				v-else-if="activeCategory === 'sync'"
				:sync-config="state.settings?.sync"
				:has-server-key="syncState.hasServerKey"
				:has-encryption-key="syncState.hasEncryptionKey"
				:saving="syncState.saving"
				:syncing="syncState.syncing"
				:error="syncState.error"
				:last-result="syncState.lastResult"
				:last-synced-at="syncState.lastSyncedAt"
				:generated-key="generatedSyncKey"
				@save="(payload) => void saveSyncConfig(payload)"
				@sync-now="() => void runSyncNow()"
				@generate-key="generatedSyncKey = generateNewEncryptionKey()"
			/>

			<ThemeSettingsSection
				v-else-if="activeCategory === 'theme'"
				:presets="presets"
				:active-preset-name="activePresetName"
				:colors="resolvedTheme.colors"
				:color-overrides="colorOverrides"
				:has-overrides="hasThemeOverrides"
				:radius="resolvedTheme.radiusPreset"
				:font-family="resolvedTheme.fontFamilyKey"
				:font-size="resolvedTheme.fontSizeKey"
				:padding="resolvedTheme.paddingKey"
				:saved-themes="savedThemes"
				:disabled="themeSaving"
				@select-preset="handleSelectPreset"
				@change-color="handleChangeColor"
				@clear-color="handleClearColor"
				@change-radius="(v) => void setRadius(v)"
				@change-font-family="(v) => void setFontFamily(v)"
				@change-font-size="(v) => void setFontSize(v)"
				@change-padding="(v) => void setPadding(v)"
				@save-theme="(label) => void saveCustomTheme(label)"
				@apply-saved-theme="(id) => void applySavedTheme(id)"
				@delete-saved-theme="(id) => void deleteSavedTheme(id)"
				@reset="handleResetTheme"
			>
				<section class="layout-setting" aria-labelledby="theme-sidebar-heading">
					<div class="layout-setting-info">
						<h3 id="theme-sidebar-heading" class="layout-setting-title">
							Persistent Desktop Sidebar
						</h3>
						<p class="layout-setting-desc">
							Keep the navigation sidebar docked open on wide screens (&ge; 768px). Narrower
							screens always use the slide-over drawer. Not affected by theme resets.
						</p>
					</div>
					<UiButton
						:variant="persistentSidebarSetting ? 'primary' : 'secondary'"
						size="sm"
						:disabled="themeSaving"
						:aria-pressed="persistentSidebarSetting"
						@click="void setPersistentSidebar(!persistentSidebarSetting)"
					>
						{{ persistentSidebarSetting ? 'Persistent: On' : 'Persistent: Off' }}
					</UiButton>
				</section>
			</ThemeSettingsSection>

			<AdvancedSettingsSection
				v-else-if="activeCategory === 'advanced'"
				:settings="state.settings"
				:is-tauri="isTauri"
				:clearing-data="clearingAllData"
				:clear-data-error="clearDataError"
				@open-voice-test="navigateTo('voice-test')"
				@clear-all-data="handleClearAllData"
			/>

			<slot name="extra-sections" :active-category="activeCategory" />
		</UiCategorizedNav>
	</main>
</template>

<style scoped>
.settings-view {
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
	padding: 0 var(--space-lg) var(--space-lg);
	max-width: 72rem;
	width: 100%;
	margin: 0 auto;
}

.layout-setting {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: var(--space-md);
	padding-top: var(--space-md);
	border-top: 1px solid var(--border);
}

.layout-setting-info {
	display: flex;
	flex-direction: column;
	gap: 0.25rem;
}

.layout-setting-title {
	margin: 0;
	font-size: 0.95rem;
	font-weight: 600;
	color: var(--text-h);
}

.layout-setting-desc {
	margin: 0;
	font-size: 0.85rem;
	color: var(--text);
	opacity: 0.85;
}
</style>
