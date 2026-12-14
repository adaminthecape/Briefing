<script setup lang="ts">
import type { Integration } from '@core/config/app-config.js';
import type { IntegrationPayload, NewIntegrationInput } from '@/state/appState.js';
import IntegrationList from '@/components/settings/IntegrationList.vue';
import IntegrationForm from '@/components/settings/IntegrationForm.vue';
import AiQueueSettingsLink from '@/components/settings/AiQueueSettingsLink.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiHeading from '@/components/ui/UiHeading.vue';

withDefaults(
	defineProps<{
		integrations: Record<string, Integration>;
		selectedIntegrationId: string | null;
		configuredSecrets: Record<string, boolean>;
		loading: boolean;
		showQueueLink?: boolean;
	}>(),
	{
		showQueueLink: true,
	},
);

const emit = defineEmits<{
	select: [id: string];
	update: [id: string, payload: IntegrationPayload];
	remove: [id: string];
	add: [payload: NewIntegrationInput];
	openQueue: [];
	openEasySetup: [];
}>();
</script>

<template>
	<div class="settings-section-stack">
		<UiCard padding="md">
			<section class="easy-setup-card" aria-labelledby="easy-setup-heading">
				<div class="easy-setup-copy">
					<UiHeading
						id="easy-setup-heading"
						:level="2"
						subtitle="See your active AI model, check device readiness, and switch to a recommended built-in model in one click."
					>
						Easy Setup
					</UiHeading>
				</div>
				<UiButton
					variant="primary"
					size="sm"
					icon="generate"
					@click="emit('openEasySetup')"
				>
					Open Easy Setup
				</UiButton>
			</section>
		</UiCard>

		<UiCard padding="md">
			<IntegrationList
				:integrations="integrations"
				:selected-integration-id="selectedIntegrationId"
				:configured-secrets="configuredSecrets"
				:loading="loading"
				@select="emit('select', $event)"
				@update="(id, payload) => emit('update', id, payload)"
				@remove="emit('remove', $event)"
			/>
		</UiCard>

		<UiCard padding="md">
			<section class="add-integration-card" aria-labelledby="add-integration-heading">
				<UiHeading id="add-integration-heading" :level="2">Add AI Integration</UiHeading>
				<IntegrationForm
					mode="add"
					:loading="loading"
					@add="emit('add', $event)"
				/>
			</section>
		</UiCard>

		<AiQueueSettingsLink v-if="showQueueLink" @open="emit('openQueue')" />
	</div>
</template>

<style scoped>
.settings-section-stack {
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
}

.add-integration-card {
	display: flex;
	flex-direction: column;
	gap: var(--space-sm);
}

.easy-setup-card {
	display: flex;
	align-items: center;
	justify-content: space-between;
	flex-wrap: wrap;
	gap: var(--space-md);
}

.easy-setup-copy {
	flex: 1 1 260px;
}
</style>
