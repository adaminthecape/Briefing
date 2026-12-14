<script setup lang="ts">
import AppIcon from '@/components/common/AppIcon.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiModal from '@/components/ui/UiModal.vue';

withDefaults(
	defineProps<{
		open: boolean;
		title: string;
		message: string;
		confirmLabel?: string;
		cancelLabel?: string;
		destructive?: boolean;
		loading?: boolean;
	}>(),
	{
		confirmLabel: 'Confirm',
		cancelLabel: 'Cancel',
		destructive: false,
		loading: false,
	},
);

const emit = defineEmits<{
	confirm: [];
	cancel: [];
}>();
</script>

<template>
	<UiModal
		:open="open"
		:title="title"
		max-width="420px"
		:loading="loading"
		@close="emit('cancel')"
	>
		<div class="dialog-body" :class="{ 'is-destructive': destructive }">
			<span v-if="destructive" class="danger-icon" aria-hidden="true">
				<AppIcon name="trash" />
			</span>
			<p class="dialog-message">{{ message }}</p>
		</div>

		<template #footer>
			<UiButton variant="secondary" :disabled="loading" @click="emit('cancel')">
				{{ cancelLabel }}
			</UiButton>
			<UiButton
				:variant="destructive ? 'danger' : 'primary'"
				:icon="destructive ? 'trash' : undefined"
				:loading="loading"
				@click="emit('confirm')"
			>
				{{ loading ? 'Working...' : confirmLabel }}
			</UiButton>
		</template>
	</UiModal>
</template>

<style scoped>
.dialog-body {
	display: flex;
	align-items: flex-start;
	gap: var(--space-sm);
}

.dialog-body.is-destructive {
	padding: var(--space-sm) var(--space-md);
	border: 1px solid var(--danger-border);
	border-radius: var(--radius-md);
	background: var(--danger-bg);
}

.danger-icon {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	flex-shrink: 0;
	margin-top: 0.15rem;
	color: var(--danger);
}

.dialog-message {
	margin: 0;
	font-size: 0.9rem;
	line-height: 1.45;
	color: var(--text-h);
}
</style>
