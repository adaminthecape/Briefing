<script setup lang="ts">
import { computed } from 'vue';

const props = withDefaults(
	defineProps<{
		/** Percentage complete (0–100), or null for an indeterminate bar. */
		value: number | null;
		label?: string;
	}>(),
	{
		label: 'Progress',
	},
);

const percent = computed(() =>
	props.value === null ? null : Math.min(100, Math.max(0, props.value)),
);
</script>

<template>
	<div
		class="ui-progress"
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
	</div>
</template>

<style scoped>
.ui-progress {
	height: 0.4rem;
	border-radius: var(--radius-pill);
	background: var(--border);
	overflow: hidden;
}

.ui-progress-fill {
	height: 100%;
	border-radius: inherit;
	background: var(--accent);
	transition: width 0.2s ease;
}

.ui-progress-fill.indeterminate {
	width: 40%;
	animation: ui-progress-slide 1.2s ease-in-out infinite;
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
