<script setup lang="ts">
import { ref } from 'vue';
import type { AppConfig } from '@core/config/app-config.js';
import SettingsFileSection from '@/components/settings/sections/SettingsFileSection.vue';
import UiBanner from '@/components/ui/UiBanner.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiHeading from '@/components/ui/UiHeading.vue';
import UiModal from '@/components/ui/UiModal.vue';

withDefaults(
	defineProps<{
		settings: AppConfig | null;
		isTauri?: boolean;
		clearingData?: boolean;
		clearDataError?: string | null;
	}>(),
	{
		isTauri: false,
		clearingData: false,
		clearDataError: null,
	},
);

const emit = defineEmits<{
	openVoiceTest: [];
	clearAllData: [];
}>();

const confirmClearOpen = ref(false);

function requestClearAllData(): void {
	confirmClearOpen.value = true;
}

function closeConfirmModal(): void {
	confirmClearOpen.value = false;
}

function confirmClearAllData(): void {
	emit('clearAllData');
}
</script>

<template>
	<div class="advanced-tab">
		<UiCard padding="md" class="advanced-section">
			<UiHeading
				:level="2"
				subtitle="Experimental and diagnostic tools that run locally in your browser."
			>
				Advanced Tools
			</UiHeading>

			<div class="tool-row">
				<div class="tool-copy">
					<span class="tool-title">Voice Model Test</span>
					<span class="tool-description">
						Download and test local neural text-to-speech models (Kokoro-82M, MMS-TTS) on
						WebGPU or WASM and compare against Web Speech voices.
					</span>
				</div>
				<UiButton
					variant="secondary"
					size="sm"
					icon="volume-high"
					@click="emit('openVoiceTest')"
				>
					Open Voice Test
				</UiButton>
			</div>
		</UiCard>

		<UiCard padding="md" class="advanced-section danger-section">
			<UiHeading
				:level="2"
				subtitle="Your articles, settings, and model caches are stored locally on this device."
			>
				Clear All Data
			</UiHeading>

			<UiBanner v-if="clearDataError" variant="error" :message="clearDataError" />

			<div class="tool-row danger-row">
				<div class="tool-copy">
					<span class="tool-title">Reset Device to Initial State</span>
					<span class="tool-description">
						Permanently remove all saved briefings, custom themes, voice preferences,
						local IndexedDB storage, and downloaded voice/AI model caches on this device,
						then reload from scratch.
					</span>
				</div>
				<UiButton
					variant="danger"
					size="sm"
					icon="trash"
					:loading="clearingData"
					:disabled="clearingData"
					@click="requestClearAllData"
				>
					Clear All Data
				</UiButton>
			</div>
		</UiCard>

		<SettingsFileSection v-if="isTauri" :settings="settings" />

		<UiModal
			:open="confirmClearOpen"
			title="Clear all local data?"
			:loading="clearingData"
			@close="closeConfirmModal"
		>
			<div class="confirm-copy">
				<p>
					This will erase all Briefing data stored in this browser and reset the app to
					its initial state:
				</p>
				<ul class="confirm-list">
					<li>All saved articles and generated briefings</li>
					<li>App settings, themes, and voice preferences</li>
					<li>Downloaded neural voice and AI model caches</li>
					<li>Welcome screen and demo session state</li>
				</ul>
				<p class="confirm-note">
					This action cannot be undone. The page will reload immediately afterward.
				</p>
			</div>
			<template #footer>
				<UiButton
					variant="secondary"
					size="sm"
					:disabled="clearingData"
					@click="closeConfirmModal"
				>
					Cancel
				</UiButton>
				<UiButton
					variant="danger"
					size="sm"
					icon="trash"
					:loading="clearingData"
					:disabled="clearingData"
					@click="confirmClearAllData"
				>
					Yes, Clear Everything
				</UiButton>
			</template>
		</UiModal>
	</div>
</template>

<style scoped>
.advanced-tab {
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
}

.advanced-section {
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
}

.danger-section {
	border-color: var(--danger-border);
}

.tool-row {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: var(--space-md);
	padding: var(--space-sm) var(--space-md);
	border: 1px solid var(--border);
	border-radius: var(--radius-md);
	background: var(--bg);
	text-align: left;
}

.danger-row {
	border-color: var(--danger-border);
	background: var(--danger-bg);
}

.tool-copy {
	flex: 1 1 240px;
	display: flex;
	flex-direction: column;
	gap: 0.2rem;
}

.tool-title {
	font-size: 0.92rem;
	font-weight: 600;
	color: var(--text-h);
}

.tool-description {
	font-size: 0.84rem;
	color: var(--text);
}

.confirm-copy {
	display: flex;
	flex-direction: column;
	gap: var(--space-sm);
	font-size: 0.9rem;
	color: var(--text);
}

.confirm-copy p {
	margin: 0;
}

.confirm-list {
	margin: 0;
	padding-left: 1.25rem;
	display: flex;
	flex-direction: column;
	gap: 0.25rem;
}

.confirm-note {
	font-size: 0.84rem;
	color: var(--danger);
	font-weight: 500;
}
</style>
