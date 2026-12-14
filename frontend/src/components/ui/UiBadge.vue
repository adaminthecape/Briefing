<script setup lang="ts">
withDefaults(
	defineProps<{
		variant?: 'default' | 'accent';
	}>(),
	{
		variant: 'default',
	},
);
</script>

<template>
	<span class="ui-badge" :class="`variant-${variant}`">
		<slot />
	</span>
</template>

<style scoped>
.ui-badge {
	display: inline-flex;
	align-items: center;
	gap: 0.25rem;
	padding: 0.15rem 0.5rem;
	border: 1px solid var(--border);
	border-radius: var(--radius-pill);
	font-size: 0.72rem;
	font-weight: 500;
	line-height: 1.3;
	color: var(--text);
	background: var(--bg);
}

.variant-accent {
	border-color: var(--accent-border);
	background: var(--accent-bg);
	color: var(--text-h);
}
</style>
