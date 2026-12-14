<script setup lang="ts">
import type { AppIconName } from '@/services/icons.js';
import AppIcon from '@/components/common/AppIcon.vue';
import UiButton from '@/components/ui/UiButton.vue';

withDefaults(
	defineProps<{
		message: string | null;
		title?: string;
		icon?: AppIconName;
		variant?: 'info' | 'success' | 'warning' | 'error' | 'accent';
		dismissible?: boolean;
	}>(),
	{
		title: undefined,
		icon: undefined,
		variant: 'info',
		dismissible: false,
	},
);

const emit = defineEmits<{
	dismiss: [];
}>();
</script>

<template>
	<div
		v-if="message || title"
		class="ui-banner"
		:class="[`variant-${variant}`, { 'has-title': Boolean(title) }]"
		:role="variant === 'error' || variant === 'warning' ? 'alert' : 'status'"
	>
		<div class="ui-banner-body">
			<AppIcon v-if="icon" :name="icon" class="ui-banner-icon" />
			<div class="ui-banner-content">
				<strong v-if="title" class="ui-banner-title">{{ title }}</strong>
				<span v-if="message" class="ui-banner-text">{{ message }}</span>
			</div>
		</div>
		<div v-if="$slots.default || dismissible" class="ui-banner-actions">
			<slot />
			<UiButton
				v-if="dismissible"
				variant="ghost"
				size="xs"
				icon="close"
				class="ui-banner-dismiss"
				aria-label="Dismiss notification"
				@click="emit('dismiss')"
			/>
		</div>
	</div>
</template>

<style scoped>
.ui-banner {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: space-between;
	gap: var(--space-sm) var(--space-md);
	padding: var(--space-sm) var(--space-md);
	border: 1px solid var(--border);
	border-radius: var(--radius-md);
	background: var(--code-bg);
	color: var(--text-h);
	font-size: 0.875rem;
	text-align: left;
	box-shadow: var(--card-shadow);
}

.variant-accent {
	border-color: var(--accent-border);
	background: color-mix(in srgb, var(--accent) 8%, var(--code-bg));
}

.variant-error,
.variant-warning {
	border-color: var(--accent-border);
	background: var(--accent-bg);
}

.variant-success {
	border-color: var(--accent-border);
}

.ui-banner-body {
	display: flex;
	align-items: center;
	gap: var(--space-sm);
	flex: 1 1 16rem;
	min-width: 0;
}

.ui-banner-icon {
	flex-shrink: 0;
	color: var(--accent);
}

.ui-banner-content {
	display: flex;
	flex-wrap: wrap;
	align-items: baseline;
	gap: 0 var(--space-sm);
	min-width: 0;
}

.ui-banner-title {
	font-weight: 600;
	color: var(--text-h);
}

.ui-banner-text {
	min-width: 0;
	word-break: break-word;
}

.has-title .ui-banner-text {
	color: var(--text);
}

.ui-banner-actions {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: var(--space-xs);
	flex-shrink: 0;
}

.ui-banner-dismiss {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 1.5rem;
	height: 1.5rem;
	padding: 0;
	border: none;
	border-radius: var(--radius-sm);
	background: transparent;
	color: var(--text);
	cursor: pointer;
}

.ui-banner-dismiss:hover {
	color: var(--text-h);
	background: var(--bg);
}
</style>
