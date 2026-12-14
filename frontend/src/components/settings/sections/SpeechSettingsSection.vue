<script setup lang="ts">
import type { SttModelInfo } from '@core/ports.js';
import type { SttPhase } from '@/state/sttState.js';
import SttSettings from '@/components/settings/SttSettings.vue';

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
}>();
</script>

<template>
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
</template>
