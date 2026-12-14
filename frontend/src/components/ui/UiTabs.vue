<script setup lang="ts">
import type { AppIconName } from '@/services/icons.js';
import AppIcon from '@/components/common/AppIcon.vue';
import UiBadge from '@/components/ui/UiBadge.vue';
import UiButton from '@/components/ui/UiButton.vue';

export interface UiTabItem {
	id: string;
	label: string;
	icon?: AppIconName;
	badge?: string | number;
	dimmed?: boolean;
}

withDefaults(
	defineProps<{
		items: readonly UiTabItem[];
		modelValue: string;
		ariaLabel?: string;
		orientation?: 'horizontal' | 'vertical' | 'responsive';
		tabRole?: 'tab' | 'nav';
	}>(),
	{
		ariaLabel: undefined,
		orientation: 'horizontal',
		tabRole: 'tab',
	},
);

const emit = defineEmits<{
	'update:modelValue': [id: string];
	select: [id: string];
}>();

function handleSelect(id: string): void {
	emit('update:modelValue', id);
	emit('select', id);
}
</script>

<template>
	<nav
		class="ui-tabs"
		:class="`orientation-${orientation}`"
		:role="tabRole === 'tab' ? 'tablist' : undefined"
		:aria-label="ariaLabel"
	>
		<UiButton
			v-for="item in items"
			:key="item.id"
			:role="tabRole === 'tab' ? 'tab' : undefined"
			variant="ghost"
			align="start"
			:layout="orientation === 'horizontal' ? 'row' : 'between'"
			:active="item.id === modelValue"
			class="ui-tab-btn"
			:class="{ dimmed: item.dimmed }"
			:aria-selected="tabRole === 'tab' ? item.id === modelValue : undefined"
			:aria-current="tabRole === 'nav' && item.id === modelValue ? 'page' : undefined"
			@click="handleSelect(item.id)"
		>
			<span class="ui-tab-main">
				<AppIcon v-if="item.icon" :name="item.icon" class="ui-tab-icon" />
				<span class="ui-tab-label">{{ item.label }}</span>
			</span>
			<UiBadge v-if="item.badge !== undefined && item.badge !== ''" variant="default">
				{{ item.badge }}
			</UiBadge>
		</UiButton>
	</nav>
</template>

<style scoped>
.ui-tabs {
	display: flex;
	gap: var(--space-xs);
}

.orientation-horizontal {
	flex-direction: row;
	align-items: center;
	gap: var(--space-sm);
	width: 100%;
	max-width: 100%;
	border-bottom: 1px solid var(--border);
	overflow-x: auto;
	overflow-y: hidden;
	scrollbar-width: none;
	-webkit-overflow-scrolling: touch;
	touch-action: pan-x;
}

.orientation-horizontal::-webkit-scrollbar {
	display: none;
}

.orientation-vertical,
.orientation-responsive {
	flex-direction: column;
}

.ui-tab-btn {
	flex-shrink: 0;
}

.orientation-vertical .ui-tab-btn,
.orientation-responsive .ui-tab-btn {
	width: 100%;
	padding: var(--space-sm) var(--space-md);
}

.orientation-horizontal .ui-tab-btn {
	width: auto;
	padding: var(--space-sm) var(--space-sm);
	border: none;
	border-bottom: 2px solid transparent;
	border-radius: 0;
	margin-bottom: -1px;
	background: transparent;
	box-shadow: none;
	white-space: nowrap;
}

.orientation-horizontal .ui-tab-btn:hover:not(:disabled) {
	border-color: transparent;
	box-shadow: none;
	color: var(--text-h);
}

.orientation-horizontal .ui-tab-btn.is-active {
	background: transparent;
	border-color: transparent;
	border-bottom-color: var(--accent);
	color: var(--text-h);
}

.ui-tab-btn.dimmed {
	opacity: 0.5;
}

.ui-tab-main {
	display: inline-flex;
	align-items: center;
	gap: var(--space-sm);
	min-width: 0;
}

.ui-tab-icon {
	flex-shrink: 0;
	width: 1em;
}

.ui-tab-label {
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

@media (max-width: 767px) {
	.orientation-responsive {
		flex-direction: row;
		align-items: center;
		gap: var(--space-sm);
		width: 100%;
		max-width: 100%;
		border-bottom: 1px solid var(--border);
		overflow-x: auto;
		overflow-y: hidden;
		scrollbar-width: none;
		-webkit-overflow-scrolling: touch;
		touch-action: pan-x;
	}

	.orientation-responsive::-webkit-scrollbar {
		display: none;
	}

	.orientation-responsive .ui-tab-btn {
		width: auto;
		flex-shrink: 0;
		padding: var(--space-sm) var(--space-sm);
		border: none;
		border-bottom: 2px solid transparent;
		border-radius: 0;
		margin-bottom: -1px;
		background: transparent;
		box-shadow: none;
		white-space: nowrap;
	}

	.orientation-responsive .ui-tab-btn:hover:not(:disabled) {
		border-color: transparent;
		box-shadow: none;
		color: var(--text-h);
	}

	.orientation-responsive .ui-tab-btn.is-active {
		background: transparent;
		border-color: transparent;
		border-bottom-color: var(--accent);
		color: var(--text-h);
	}
}
</style>
