<script setup lang="ts">
import type { ThemeColorKey } from '@core/config/theme.js';
import type { AppIconName } from '@/services/icons.js';
import AppIcon from '@/components/common/AppIcon.vue';
import UiTooltip from '@/components/ui/UiTooltip.vue';

defineOptions({
	inheritAttrs: false,
});

withDefaults(
	defineProps<{
		label?: string;
		badge?: string | number;
		ariaLabel?: string;
		tooltip?: string;
		tooltipPosition?: 'top' | 'bottom' | 'left' | 'right';
		variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
		color?: ThemeColorKey;
		size?: 'xs' | 'sm' | 'md';
		align?: 'center' | 'start';
		layout?: 'row' | 'column' | 'between';
		icon?: AppIconName;
		active?: boolean;
		block?: boolean;
		loading?: boolean;
		disabled?: boolean;
		type?: 'button' | 'submit' | 'reset';
	}>(),
	{
		label: undefined,
		badge: undefined,
		ariaLabel: undefined,
		tooltip: undefined,
		tooltipPosition: 'top',
		variant: 'secondary',
		color: undefined,
		size: 'md',
		align: 'center',
		layout: 'row',
		icon: undefined,
		active: false,
		block: false,
		loading: false,
		disabled: false,
		type: 'button',
	},
);
</script>

<template>
	<UiTooltip v-if="tooltip" :text="tooltip" :position="tooltipPosition" :class="{ 'ui-btn-tooltip-block': block }">
		<button
			v-bind="$attrs"
			:type="type"
			class="ui-btn"
			:class="[
				`variant-${variant}`,
				`size-${size}`,
				`align-${align}`,
				`layout-${layout}`,
				color ? `color-${color}` : undefined,
				{ 'is-active': active, 'is-block': block },
			]"
			:aria-label="ariaLabel || (!label && !$slots.default ? tooltip : undefined)"
			:disabled="disabled || loading"
		>
			<AppIcon v-if="icon" :name="icon" />
			<span v-if="label || $slots.default" class="ui-btn-label">
				<slot>{{ label }}</slot>
				<span v-if="badge !== undefined" class="ui-btn-badge">{{ badge }}</span>
			</span>
		</button>
	</UiTooltip>
	<button
		v-else
		v-bind="$attrs"
		:type="type"
		class="ui-btn"
		:class="[
			`variant-${variant}`,
			`size-${size}`,
			`align-${align}`,
			`layout-${layout}`,
			color ? `color-${color}` : undefined,
			{ 'is-active': active, 'is-block': block },
		]"
		:aria-label="ariaLabel"
		:disabled="disabled || loading"
	>
		<AppIcon v-if="icon" :name="icon" />
		<span v-if="label || $slots.default" class="ui-btn-label">
			<slot>{{ label }}</slot>
			<span v-if="badge !== undefined" class="ui-btn-badge">{{ badge }}</span>
		</span>
	</button>
</template>

<style scoped>
.ui-btn-tooltip-block {
	width: 100%;
}

.ui-btn {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	gap: var(--space-xs);
	border-radius: var(--radius-md);
	border: 1px solid var(--border);
	font-family: var(--sans);
	font-weight: 500;
	line-height: 1.25;
	cursor: pointer;
	transition:
		border-color 0.15s ease,
		background-color 0.15s ease,
		box-shadow 0.15s ease,
		color 0.15s ease,
		opacity 0.15s ease;
}

.ui-btn:hover:not(:disabled) {
	border-color: var(--accent-border);
	box-shadow: 0 0 0 3px var(--accent-bg);
}

.ui-btn.align-start {
	justify-content: flex-start;
	text-align: left;
}

.ui-btn-label {
	display: inline-flex;
	align-items: center;
	gap: inherit;
	min-width: 0;
}

.ui-btn-badge {
	display: inline-flex;
	align-items: center;
	justify-content: center;
	padding: 0.1rem 0.4rem;
	border-radius: var(--radius-pill);
	background: var(--code-bg);
	color: var(--text);
	font-size: 0.76rem;
}

.ui-btn.align-start .ui-btn-label {
	flex: 1;
}

.ui-btn.layout-column .ui-btn-label {
	display: flex;
	flex-direction: column;
	align-items: stretch;
	gap: var(--space-sm);
	width: 100%;
	min-width: 0;
}

.ui-btn.layout-between .ui-btn-label {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: var(--space-sm);
	width: 100%;
	min-width: 0;
}

.ui-btn.is-block {
	width: 100%;
}

.ui-btn:focus-visible {
	outline: 2px solid var(--accent);
	outline-offset: 2px;
}

.ui-btn:disabled {
	opacity: 0.55;
	cursor: default;
}

.size-xs {
	padding: calc(var(--space-xs) * 1.35);
	font-size: 0.78rem;
}

.size-sm {
	padding: calc(var(--space-xs) * 1.35) calc(var(--space-sm) * 1.35);
	font-size: 0.82rem;
}

.size-md {
	padding: calc(var(--space-sm) * 1.35) calc(var(--space-md) * 1.35);
	font-size: 0.9rem;
}

.variant-secondary {
	background: var(--bg);
	color: var(--text-h);
}

.variant-primary {
	background: var(--accent-bg);
	border-color: var(--accent-border);
	color: var(--text-h);
}

.variant-primary:hover:not(:disabled) {
	border-color: var(--accent);
}

.variant-ghost {
	background: transparent;
	border-color: transparent;
	color: var(--text);
}

.variant-ghost:hover:not(:disabled) {
	color: var(--text-h);
}

.variant-danger {
	background: var(--danger-bg);
	border-color: var(--danger-border);
	color: var(--danger);
}

.variant-danger:hover:not(:disabled) {
	background: var(--danger);
	border-color: var(--danger);
	color: #ffffff;
	box-shadow: 0 0 0 3px var(--danger-bg);
}

.ui-btn.is-active {
	background: var(--accent-bg);
	border-color: var(--accent-border);
	color: var(--text-h);
}

/* Explicit theme color overrides (restricted to ThemeColorKey) */
.color-background {
	background: var(--bg);
	border-color: var(--border);
	color: var(--text-h);
}

.color-surface {
	background: var(--code-bg);
	border-color: var(--border);
	color: var(--text-h);
}

.color-text {
	color: var(--text);
}

.color-heading {
	color: var(--text-h);
}

.color-border {
	border-color: var(--border);
}

.color-accent {
	background: var(--accent-bg);
	border-color: var(--accent-border);
	color: var(--accent);
}

.color-accent:hover:not(:disabled) {
	border-color: var(--accent);
}

.color-hover {
	background: var(--accent-bg);
	border-color: var(--accent-border);
	color: var(--text-h);
}

.variant-ghost.color-background,
.variant-ghost.color-surface,
.variant-ghost.color-accent,
.variant-ghost.color-hover {
	background: transparent;
	border-color: transparent;
}

.variant-ghost.color-accent:hover:not(:disabled) {
	background: var(--accent-bg);
	color: var(--accent);
}
</style>
