<script setup lang="ts">
withDefaults(
	defineProps<{
		level?: 1 | 2 | 3 | 4;
		subtitle?: string;
		id?: string;
		align?: 'left' | 'center';
	}>(),
	{
		level: 2,
		subtitle: undefined,
		id: undefined,
		align: 'left',
	},
);
</script>

<template>
	<div class="ui-heading-wrap" :class="`align-${align}`">
		<component :is="`h${level}`" :id="id" class="ui-heading" :class="`level-${level}`">
			<slot />
		</component>
		<p v-if="subtitle" class="ui-heading-subtitle">{{ subtitle }}</p>
	</div>
</template>

<style scoped>
.ui-heading-wrap {
	display: flex;
	flex-direction: column;
	gap: var(--space-xs);
	text-align: left;
}

.ui-heading-wrap.align-center {
	text-align: center;
	align-items: center;
}

.ui-heading {
	margin: 0;
	font-family: var(--heading);
	font-weight: 600;
	color: var(--text-h);
	line-height: 1.25;
}

.level-1 {
	font-size: 1.65rem;
	letter-spacing: var(--heading-letter-spacing, -0.02em);
}

.level-2 {
	font-size: 1.2rem;
	letter-spacing: var(--heading-letter-spacing, -0.01em);
}

.level-3 {
	font-size: 1rem;
}

.level-4 {
	font-size: 0.875rem;
}

.ui-heading-subtitle {
	margin: 0;
	font-size: 0.875rem;
	color: var(--text);
}
</style>
