<script setup lang="ts">
import type { SttModelInfo } from '@core/ports.js';
import type { SttPhase } from '@/state/sttState.js';
import SttSettings from '@/components/settings/SttSettings.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiHeading from '@/components/ui/UiHeading.vue';

defineProps<{
	speechEnabled: boolean;
	selectedModel: string;
	models: SttModelInfo[];
	phase: SttPhase;
	loading: boolean;
	error: string | null;
	lastTranscript: string;
}>();

const emit = defineEmits<{
	toggleSpeech: [enabled: boolean];
	selectModel: [modelId: string];
	reload: [];
	openFolder: [];
	toggleTestRecord: [];
	openEasyVoiceSetup: [];
}>();
</script>

<template>
	<div class="settings-section-stack">
		<UiCard padding="md">
			<section class="easy-setup-card" aria-labelledby="easy-voice-setup-heading">
				<div class="easy-setup-copy">
					<UiHeading
						id="easy-voice-setup-heading"
						:level="2"
						subtitle="Preview and choose your default voice for spoken briefings and chat read-aloud."
					>
						Easy Voice Setup
					</UiHeading>
				</div>
				<UiButton
					variant="primary"
					size="sm"
					icon="generate"
					@click="emit('openEasyVoiceSetup')"
				>
					Open Easy Voice Setup
				</UiButton>
			</section>
		</UiCard>

		<SttSettings
			:speech-enabled="speechEnabled"
			:selected-model="selectedModel"
			:models="models"
			:phase="phase"
			:loading="loading"
			:error="error"
			:last-transcript="lastTranscript"
			@toggle-speech="emit('toggleSpeech', $event)"
			@select-model="emit('selectModel', $event)"
			@reload="emit('reload')"
			@open-folder="emit('openFolder')"
			@toggle-test-record="emit('toggleTestRecord')"
		/>
	</div>
</template>

<style scoped>
.settings-section-stack {
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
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
