<script setup lang="ts">
import type { Integration } from '@core/config/app-config.js';
import AiModelPicker from '@/components/common/AiModelPicker.vue';

withDefaults(
	defineProps<{
		integrations: Record<string, Integration>;
		selectedIntegrationId: string | null;
		selectedModel: string;
		models: readonly string[];
		modelsLoading?: boolean;
		modelsFallbackReason?: string | null;
		disabled?: boolean;
	}>(),
	{
		modelsLoading: false,
		modelsFallbackReason: null,
		disabled: false,
	},
);

const emit = defineEmits<{
	selectIntegration: [id: string];
	selectModel: [model: string];
	refreshModels: [];
	openEasySetup: [];
}>();
</script>

<template>
	<div class="sidebar-ai-picker">
		<AiModelPicker
			:integrations="integrations"
			:selected-integration-id="selectedIntegrationId"
			:selected-model="selectedModel"
			:models="models"
			:models-loading="modelsLoading"
			:models-fallback-reason="modelsFallbackReason"
			:disabled="disabled"
			placement="up"
			aria-label="Global AI selection"
			:show-easy-setup="true"
			@select-integration="(id) => emit('selectIntegration', id)"
			@select-model="(model) => emit('selectModel', model)"
			@refresh-models="emit('refreshModels')"
			@open-easy-setup="emit('openEasySetup')"
		/>
	</div>
</template>

<style scoped>
.sidebar-ai-picker {
	padding-bottom: 0.45rem;
	margin-bottom: 0.4rem;
	border-bottom: 1px solid var(--border);
}
</style>
