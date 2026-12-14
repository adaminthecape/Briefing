<script setup lang="ts">
import { ref } from 'vue';
import type { AppIconName } from '@/services/icons.js';
import ConfirmDialog from '@/components/common/ConfirmDialog.vue';
import UiButton from '@/components/ui/UiButton.vue';

defineOptions({
	inheritAttrs: false,
});

withDefaults(
	defineProps<{
		label?: string;
		ariaLabel?: string;
		tooltip?: string;
		tooltipPosition?: 'top' | 'bottom' | 'left' | 'right';
		size?: 'xs' | 'sm' | 'md';
		icon?: AppIconName;
		block?: boolean;
		loading?: boolean;
		disabled?: boolean;
		confirmTitle?: string;
		confirmMessage?: string;
		confirmLabel?: string;
		cancelLabel?: string;
	}>(),
	{
		label: undefined,
		ariaLabel: undefined,
		tooltip: undefined,
		tooltipPosition: 'top',
		size: 'sm',
		icon: 'trash',
		block: false,
		loading: false,
		disabled: false,
		confirmTitle: 'Confirm Delete',
		confirmMessage: 'Are you sure you want to delete this item? This action cannot be undone.',
		confirmLabel: undefined,
		cancelLabel: 'Cancel',
	},
);

const emit = defineEmits<{
	confirm: [];
}>();

const confirmOpen = ref(false);

function handleConfirm(): void {
	confirmOpen.value = false;
	emit('confirm');
}
</script>

<template>
	<UiButton
		v-bind="$attrs"
		variant="danger"
		:size="size"
		:icon="icon"
		:label="label"
		:aria-label="ariaLabel ?? (!label ? (tooltip ?? 'Delete') : undefined)"
		:tooltip="tooltip"
		:tooltip-position="tooltipPosition"
		:block="block"
		:loading="loading"
		:disabled="disabled"
		@click="confirmOpen = true"
	/>

	<ConfirmDialog
		:open="confirmOpen"
		:title="confirmTitle"
		:message="confirmMessage"
		:confirm-label="confirmLabel ?? label ?? 'Delete'"
		:cancel-label="cancelLabel"
		destructive
		:loading="loading"
		@confirm="handleConfirm"
		@cancel="confirmOpen = false"
	/>
</template>
