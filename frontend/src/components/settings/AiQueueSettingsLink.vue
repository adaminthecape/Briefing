<script setup lang="ts">
import UiButton from '@/components/ui/UiButton.vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiHeading from '@/components/ui/UiHeading.vue';

const emit = defineEmits<{
	open: [];
}>();
</script>

<template>
	<UiCard padding="md" aria-labelledby="ai-queue-link-heading">
		<div class="ai-queue-link">
			<div class="ai-queue-copy">
				<UiHeading
					id="ai-queue-link-heading"
					:level="2"
					subtitle="See the stage agent jobs queued or running across all categories, and any that failed."
				>
					AI Queue
				</UiHeading>
			</div>
			<UiButton
				variant="secondary"
				size="sm"
				icon="chevron-right"
				label="Open AI Queue"
				@click="emit('open')"
			/>
		</div>
	</UiCard>
</template>

<style scoped>
.ai-queue-link {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: 0.75rem 1rem;
}

.ai-queue-copy {
	flex: 1 1 200px;
	min-width: 0;
}
</style>
