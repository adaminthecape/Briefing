<script setup lang="ts">
import { computed } from 'vue';
import { APP_META } from '@/config/appMeta.js';
import type { ActiveView } from '@/state/navigationState.js';
import UiBadge from '@/components/ui/UiBadge.vue';
import UiBanner from '@/components/ui/UiBanner.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiHeading from '@/components/ui/UiHeading.vue';
import UiPageHeader from '@/components/ui/UiPageHeader.vue';

const props = defineProps<{
	selectedIntegrationId: string | null;
	selectedModel: string;
}>();

const emit = defineEmits<{
	navigate: [view: ActiveView];
}>();

const hasModelConfigured = computed(() => Boolean(props.selectedModel?.trim()));
const noModelMessage = computed(() =>
	hasModelConfigured.value
		? null
		: `No AI model is currently selected${
				props.selectedIntegrationId ? ` for ${props.selectedIntegrationId}` : ''
			}. Choose a model from the sidebar or configure an integration in Settings.`,
);

interface QuickActionCard {
	view: ActiveView;
	title: string;
	description: string;
	buttonLabel: string;
	icon: 'ai' | 'volume-high' | 'cog';
}

const QUICK_ACTIONS: QuickActionCard[] = [
	{
		view: 'chat',
		title: 'AI Chat',
		description: 'Converse with your configured local WebGPU or OpenAI-compatible model.',
		buttonLabel: 'Open AI Chat',
		icon: 'ai',
	},
	{
		view: 'voice-test',
		title: 'Voice Test',
		description: 'Test speech-to-text transcription and text-to-speech voice playback.',
		buttonLabel: 'Open Voice Test',
		icon: 'volume-high',
	},
	{
		view: 'settings',
		title: 'Settings & Theme',
		description: 'Configure AI integrations, theme tokens, speech pipelines, and sync.',
		buttonLabel: 'Open Settings',
		icon: 'cog',
	},
];
</script>

<template>
	<main class="home-view">
		<UiPageHeader
			:title="APP_META.name"
			subtitle="Local-first audio briefing workspace with AI chat, neural speech, and live theming."
		>
			<template #actions>
				<UiBadge :variant="hasModelConfigured ? 'accent' : 'default'">
					{{ hasModelConfigured ? `Model: ${selectedModel}` : 'No model selected' }}
				</UiBadge>
			</template>
		</UiPageHeader>

		<UiBanner :message="noModelMessage" variant="info" />

		<section class="quick-actions-grid" aria-label="Workspace features">
			<UiCard
				v-for="item in QUICK_ACTIONS"
				:key="item.view"
				padding="sm"
				class="quick-action-card"
			>
				<div class="card-body">
					<UiHeading :level="3">{{ item.title }}</UiHeading>
					<p class="card-description">{{ item.description }}</p>
				</div>
				<div class="card-footer">
					<UiButton
						variant="secondary"
						size="sm"
						:icon="item.icon"
						:label="item.buttonLabel"
						@click="emit('navigate', item.view)"
					/>
				</div>
			</UiCard>
		</section>
	</main>
</template>

<style scoped>
.home-view {
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
	max-width: 960px;
	width: 100%;
	margin: 0 auto;
	padding: 0 var(--space-lg) var(--space-lg);
	box-sizing: border-box;
}

.quick-actions-grid {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
	gap: var(--space-sm);
}

.quick-action-card {
	display: flex;
	flex-direction: column;
	justify-content: space-between;
	gap: var(--space-sm);
}

.card-body {
	display: flex;
	flex-direction: column;
	gap: var(--space-xs);
}

.card-description {
	margin: 0;
	color: var(--text);
	font-size: 0.92rem;
	line-height: 1.5;
}

.card-footer {
	display: flex;
	justify-content: flex-start;
}
</style>
