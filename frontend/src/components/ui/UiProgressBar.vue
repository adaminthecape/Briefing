<script setup lang="ts">
import { computed } from 'vue';

const props = withDefaults(
	defineProps<{
		/** Percentage complete (0–100), or null for an indeterminate bar. */
		value: number | null;
		label?: string;
		/** Renders the bar at a slightly taller fixed height with optional text centered inside. */
		inlineText?: string | null;
		/** Keeps the taller bar height even when `inlineText` is empty, preventing layout shift. */
		compactInline?: boolean;
	}>(),
	{
		label: 'Progress',
		inlineText: null,
		compactInline: false,
	},
);

const percent = computed(() =>
	props.value === null ? null : Math.min(100, Math.max(0, props.value)),
);

const hasInlineMode = computed(() => props.compactInline || Boolean(props.inlineText));
</script>

<template>
	<div
		class="ui-progress"
		:class="{ 'with-inline': hasInlineMode }"
		role="progressbar"
		:aria-label="label"
		aria-valuemin="0"
		aria-valuemax="100"
		:aria-valuenow="percent ?? undefined"
	>
		<div
			class="ui-progress-fill"
			:class="{ indeterminate: percent === null }"
			:style="percent === null ? undefined : { width: `${percent}%` }"
		/>
		<span v-if="inlineText" class="ui-progress-text">{{ inlineText }}</span>
	</div>
</template>

<style scoped>
.ui-progress {
	position: relative;
	height: 0.4rem;
	border-radius: var(--radius-pill);
	background: var(--border);
	overflow: hidden;
}

.ui-progress.with-inline {
	height: 1.1rem;
	display: flex;
	align-items: center;
	justify-content: center;
}

.ui-progress-fill {
	position: absolute;
	inset: 0 auto 0 0;
	height: 100%;
	border-radius: inherit;
	background: var(--accent);
	transition: width 0.2s ease;
}

.ui-progress.with-inline .ui-progress-fill {
	background: color-mix(in srgb, var(--accent) 45%, transparent);
}

.ui-progress-fill.indeterminate {
	width: 40%;
	animation: ui-progress-slide 1.2s ease-in-out infinite;
}

.ui-progress-text {
	position: relative;
	z-index: 1;
	padding-inline: var(--space-sm);
	font-size: 0.72rem;
	font-weight: 600;
	line-height: 1;
	color: var(--text-h);
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

@keyframes ui-progress-slide {
	from {
		transform: translateX(-100%);
	}
	to {
		transform: translateX(250%);
	}
}
</style>
