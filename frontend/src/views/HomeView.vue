<script setup lang="ts">
import { APP_META } from '@/config/appMeta.js';
import type { ActiveView } from '@/state/navigationState.js';
import UiButton from '@/components/ui/UiButton.vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiHeading from '@/components/ui/UiHeading.vue';
import UiPageHeader from '@/components/ui/UiPageHeader.vue';

const emit = defineEmits<{
	navigate: [view: ActiveView];
}>();
</script>

<template>
	<main class="home-view">
		<UiPageHeader
			:title="APP_META.name"
			subtitle="Local-first audio briefing workspace."
		/>

		<UiCard padding="md" class="home-stub-card">
			<div class="card-body">
				<UiHeading :level="3">Theme Settings</UiHeading>
				<p class="card-description">
					Customize colors, typography, spacing, and saved themes.
				</p>
			</div>
			<div class="card-footer">
				<UiButton
					variant="secondary"
					size="sm"
					icon="palette"
					label="Open Theme Settings"
					@click="emit('navigate', 'settings')"
				/>
			</div>
		</UiCard>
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

.home-stub-card {
	display: flex;
	flex-direction: column;
	gap: var(--space-sm);
	max-width: 420px;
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
