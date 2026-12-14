<script setup lang="ts">
import type { AppConfig } from '@core/config/app-config.js';
import AppSettingsSummary from '@/components/settings/AppSettingsSummary.vue';

defineProps<{
	settings: AppConfig | null;
}>();
</script>

<template>
	<AppSettingsSummary :settings="settings" />
</template>
