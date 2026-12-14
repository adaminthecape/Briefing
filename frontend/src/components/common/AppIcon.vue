<script setup lang="ts">
import { computed } from 'vue';
import { FontAwesomeIcon } from '@fortawesome/vue-fontawesome';
import { resolveIcon, type AppIconName } from '@/services/icons.js';

const props = withDefaults(
	defineProps<{
		name: AppIconName;
		fixedWidth?: boolean;
	}>(),
	{
		fixedWidth: true,
	},
);

const iconTuple = computed(() => resolveIcon(props.name));
</script>

<template>
	<FontAwesomeIcon :icon="iconTuple" :fixed-width="fixedWidth" aria-hidden="true" />
</template>
