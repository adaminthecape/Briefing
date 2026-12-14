<script setup lang="ts">
import type { ModelLoadStatus } from '@core/llm/local/model-load.js';
import UiBanner from '@/components/ui/UiBanner.vue';
import UiProgressBar from '@/components/ui/UiProgressBar.vue';

defineProps<{
	status: ModelLoadStatus;
}>();
</script>

<template>
	<div
		v-if="status.state === 'loading' || status.state === 'error'"
		class="model-load"
		aria-label="In-browser model status"
	>
		<template v-if="status.state === 'loading'">
			<div class="model-load-header">
				<span class="model-load-title">
					{{ status.progress === null ? 'Preparing model' : 'Downloading model' }}
				</span>
				<span v-if="status.progress !== null" class="model-load-value">
					{{ status.progress }}%
				</span>
			</div>
			<p class="model-load-detail">{{ status.file ?? status.modelId }}</p>
			<UiProgressBar :value="status.progress" label="Model download progress" />
		</template>
		<UiBanner
			v-else
			variant="error"
			:message="`Model ${status.modelId} failed to load: ${status.message}`"
		/>
	</div>
</template>

<style scoped>
.model-load {
	display: flex;
	flex-direction: column;
	gap: 0.35rem;
	padding-bottom: 0.6rem;
	margin-bottom: 0.4rem;
	border-bottom: 1px solid var(--border);
}

.model-load-header {
	display: flex;
	align-items: baseline;
	justify-content: space-between;
	gap: 0.5rem;
	padding: 0 0.15rem;
}

.model-load-title {
	font-size: 0.7rem;
	font-weight: 600;
	text-transform: uppercase;
	letter-spacing: 0.06em;
	color: var(--text);
}

.model-load-value {
	font-size: 0.8rem;
	font-weight: 600;
	color: var(--text-h);
}

.model-load-detail {
	margin: 0;
	padding: 0 0.15rem;
	font-size: 0.75rem;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
	opacity: 0.75;
}
</style>
