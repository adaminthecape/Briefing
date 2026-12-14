<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue';
import type { AppIconName } from '@/services/icons.js';
import UiButton from '@/components/ui/UiButton.vue';

export interface ActionMenuItem {
	id?: string;
	label: string;
	icon?: AppIconName;
	variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
	disabled?: boolean;
	loading?: boolean;
	onClick: () => void;
}

withDefaults(
	defineProps<{
		actions: readonly ActionMenuItem[];
		label?: string;
		ariaLabel?: string;
		icon?: AppIconName;
		variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
		size?: 'xs' | 'sm' | 'md';
		align?: 'left' | 'right';
	}>(),
	{
		label: 'Actions',
		ariaLabel: 'Actions',
		icon: 'bars',
		variant: 'secondary',
		size: 'sm',
		align: 'right',
	},
);

const open = ref(false);
const rootRef = ref<HTMLElement | null>(null);

function toggleMenu(): void {
	open.value = !open.value;
}

function closeMenu(): void {
	open.value = false;
}

function handleActionClick(action: ActionMenuItem): void {
	if (action.disabled || action.loading) {
		return;
	}
	closeMenu();
	action.onClick();
}

function handlePointerDown(event: PointerEvent): void {
	if (!open.value) {
		return;
	}
	const target = event.target;
	if (target instanceof Node && rootRef.value && !rootRef.value.contains(target)) {
		closeMenu();
	}
}

function handleKeydown(event: KeyboardEvent): void {
	if (open.value && event.key === 'Escape') {
		closeMenu();
	}
}

onMounted(() => {
	document.addEventListener('pointerdown', handlePointerDown);
	window.addEventListener('keydown', handleKeydown);
});

onUnmounted(() => {
	document.removeEventListener('pointerdown', handlePointerDown);
	window.removeEventListener('keydown', handleKeydown);
});
</script>

<template>
	<div ref="rootRef" class="ui-action-menu">
		<UiButton
			:variant="variant"
			:size="size"
			:icon="icon"
			:label="label"
			:aria-label="ariaLabel"
			aria-haspopup="menu"
			:aria-expanded="open"
			@click="toggleMenu"
		/>

		<div
			v-if="open"
			class="ui-action-menu-panel"
			:class="`align-${align}`"
			role="menu"
		>
			<UiButton
				v-for="(action, index) in actions"
				:key="action.id ?? `${action.label}-${index}`"
				role="menuitem"
				:variant="action.variant === 'primary' ? 'primary' : 'ghost'"
				size="sm"
				align="start"
				block
				:icon="action.icon"
				:label="action.label"
				:disabled="action.disabled"
				:loading="action.loading"
				@click="handleActionClick(action)"
			/>
		</div>
	</div>
</template>

<style scoped>
.ui-action-menu {
	position: relative;
	display: inline-flex;
}

.ui-action-menu-panel {
	position: absolute;
	top: calc(100% + var(--space-xs));
	z-index: 50;
	min-width: 11rem;
	display: flex;
	flex-direction: column;
	gap: var(--space-xs);
	padding: var(--space-xs);
	border-radius: var(--radius-md);
	border: 1px solid var(--border);
	background: var(--bg);
	box-shadow: var(--shadow);
}

.ui-action-menu-panel.align-right {
	right: 0;
}

.ui-action-menu-panel.align-left {
	left: 0;
}
</style>
