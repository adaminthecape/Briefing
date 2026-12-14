<script setup lang="ts">
import UiBanner from '@/components/ui/UiBanner.vue';

defineProps<{
	message: string | null;
}>();
</script>

<template>
	<UiBanner :message="message" variant="error" />
</template>
