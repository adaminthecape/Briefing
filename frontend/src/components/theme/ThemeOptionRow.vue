<script setup lang="ts">
import type { ThemeColors } from '@core/config/theme.js';
import AppIcon from '@/components/common/AppIcon.vue';
import UiBadge from '@/components/ui/UiBadge.vue';

withDefaults(
	defineProps<{
		label: string;
		colors: ThemeColors;
		badge?: string;
		badgeVariant?: 'default' | 'accent';
		selected?: boolean;
	}>(),
	{
		badge: undefined,
		badgeVariant: 'default',
		selected: false,
	},
);
</script>

<template>
	<span class="theme-option-row">
		<span class="theme-swatch-bar" aria-hidden="true">
			<span
				class="theme-swatch-chip"
				:style="{ backgroundColor: colors.background }"
			/>
			<span
				class="theme-swatch-chip"
				:style="{ backgroundColor: colors.surface }"
			/>
			<span
				class="theme-swatch-chip"
				:style="{ backgroundColor: colors.accent }"
			/>
			<span
				class="theme-swatch-chip"
				:style="{ backgroundColor: colors.heading }"
			/>
		</span>

		<span class="theme-option-text">
			<span class="theme-option-name">{{ label }}</span>
		</span>

		<UiBadge
			v-if="badge"
			:variant="badgeVariant"
			class="theme-option-badge"
		>
			{{ badge }}
		</UiBadge>

		<AppIcon
			v-if="selected"
			name="check"
			class="theme-option-check"
			aria-hidden="true"
		/>
	</span>
</template>

<style scoped>
.theme-option-row {
	display: flex;
	align-items: center;
	gap: var(--space-sm);
	width: 100%;
	min-width: 0;
}

.theme-swatch-bar {
	display: inline-flex;
	align-items: center;
	border-radius: var(--radius-sm);
	overflow: hidden;
	border: 1px solid color-mix(in srgb, var(--border) 85%, transparent);
	flex-shrink: 0;
}

.theme-swatch-chip {
	width: 0.65rem;
	height: 1rem;
}

.theme-option-text {
	flex: 1;
	min-width: 0;
	text-align: left;
}

.theme-option-name {
	display: block;
	font-weight: 500;
	color: var(--text-h);
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

.theme-option-badge {
	flex-shrink: 0;
	text-transform: capitalize;
}

.theme-option-check {
	color: var(--accent);
	font-size: 0.8rem;
	flex-shrink: 0;
}
</style>
