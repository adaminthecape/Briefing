<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue';
import UiButton from '@/components/ui/UiButton.vue';

const props = withDefaults(
	defineProps<{
		open: boolean;
		title: string;
		maxWidth?: string;
		closeOnBackdrop?: boolean;
		loading?: boolean;
	}>(),
	{
		maxWidth: '520px',
		closeOnBackdrop: true,
		loading: false,
	},
);

const emit = defineEmits<{
	close: [];
}>();

function handleKeydown(event: KeyboardEvent): void {
	if (props.open && !props.loading && event.key === 'Escape') {
		emit('close');
	}
}

onMounted(() => {
	window.addEventListener('keydown', handleKeydown);
});

onUnmounted(() => {
	window.removeEventListener('keydown', handleKeydown);
});
</script>

<template>
	<Teleport to="body">
		<div
			v-if="open"
			class="ui-modal-backdrop"
			role="presentation"
			@click.self="closeOnBackdrop && !loading && emit('close')"
		>
			<div
				class="ui-modal-panel"
				:style="{ maxWidth }"
				role="dialog"
				aria-modal="true"
				:aria-label="title"
			>
				<header class="ui-modal-header">
					<h3 class="ui-modal-title">{{ title }}</h3>
					<UiButton
						variant="ghost"
						size="xs"
						icon="close"
						class="ui-modal-close"
						aria-label="Close dialog"
						:disabled="loading"
						@click="emit('close')"
					/>
				</header>

				<div class="ui-modal-body">
					<slot />
				</div>

				<footer v-if="$slots.footer" class="ui-modal-footer">
					<slot name="footer" />
				</footer>
			</div>
		</div>
	</Teleport>
</template>

<style scoped>
.ui-modal-backdrop {
	position: fixed;
	inset: 0;
	z-index: 100;
	display: flex;
	align-items: center;
	justify-content: center;
	padding: var(--space-lg);
	background: rgba(0, 0, 0, 0.55);
}

.ui-modal-panel {
	width: 100%;
	max-height: 85vh;
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
	padding: var(--space-lg);
	border-radius: var(--radius-lg);
	border: 1px solid var(--border);
	background: var(--bg);
	color: var(--text);
	font-family: var(--sans);
	box-shadow: var(--shadow);
	text-align: left;
	overflow: hidden;
}

.ui-modal-header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: var(--space-sm);
}

.ui-modal-title {
	margin: 0;
	font-family: var(--heading);
	font-size: 1.1rem;
	font-weight: 600;
	color: var(--text-h);
}

.ui-modal-close {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 2rem;
	height: 2rem;
	padding: 0;
	border: 1px solid transparent;
	border-radius: var(--radius-sm);
	background: transparent;
	color: var(--text);
	cursor: pointer;
}

.ui-modal-close:hover:not(:disabled) {
	background: var(--accent-bg);
	border-color: var(--accent-border);
	color: var(--text-h);
}

.ui-modal-body {
	overflow-y: auto;
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
}

.ui-modal-footer {
	display: flex;
	justify-content: flex-end;
	gap: var(--space-sm);
	padding-top: var(--space-sm);
	border-top: 1px solid var(--border);
}
</style>
