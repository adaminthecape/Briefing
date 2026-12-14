<script setup lang="ts">
import type { AppIconName } from '@/services/icons.js';
import AppIcon from '@/components/common/AppIcon.vue';
import UiActionMenu from '@/components/ui/UiActionMenu.vue';
import UiBadge from '@/components/ui/UiBadge.vue';
import UiButton from '@/components/ui/UiButton.vue';

export interface PageHeaderAction {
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
		title: string;
		icon?: AppIconName;
		codeBadge?: string;
		badge?: string;
		badgeVariant?: 'default' | 'accent';
		actions?: readonly PageHeaderAction[];
		collapseActionsOnMobile?: boolean;
	}>(),
	{
		icon: undefined,
		codeBadge: undefined,
		badge: undefined,
		badgeVariant: 'accent',
		actions: () => [],
		collapseActionsOnMobile: true,
	},
);
</script>

<template>
	<header class="ui-page-header">
		<div class="title-row">
			<AppIcon v-if="icon" :name="icon" class="page-icon" />
			<h1 class="page-title">{{ title }}</h1>
			<code v-if="codeBadge" class="code-badge">{{ codeBadge }}</code>
			<UiBadge v-if="badge" :variant="badgeVariant">{{ badge }}</UiBadge>
			<slot name="badges" />
		</div>

		<div v-if="actions.length > 0 || $slots.actions" class="header-actions">
			<slot name="actions">
				<div
					class="header-actions-inline"
					:class="{ 'hide-on-mobile': collapseActionsOnMobile && actions.length > 1 }"
				>
					<UiButton
						v-for="(action, index) in actions"
						:key="action.id ?? `${action.label}-${index}`"
						:variant="action.variant ?? 'secondary'"
						size="sm"
						:icon="action.icon"
						:label="action.label"
						:disabled="action.disabled"
						:loading="action.loading"
						@click="action.onClick"
					/>
				</div>

				<div
					v-if="collapseActionsOnMobile && actions.length > 1"
					class="header-actions-menu"
				>
					<UiActionMenu :actions="actions" />
				</div>
			</slot>
		</div>
	</header>
</template>

<style scoped>
.ui-page-header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: var(--space-md);
	width: 100%;
	min-height: 2.75rem;
	padding: var(--space-sm) 0;
	border-bottom: 1px solid color-mix(in srgb, var(--border) 65%, transparent);
	box-sizing: border-box;
	text-align: left;
}

.title-row {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: var(--space-sm);
	min-width: 0;
	flex: 1 1 auto;
}

.page-icon {
	font-size: 1.15rem;
	color: var(--accent);
	flex-shrink: 0;
}

.page-title {
	margin: 0;
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
	font-family: var(--heading);
	font-size: 1.4rem;
	font-weight: 600;
	line-height: 1.25;
	letter-spacing: var(--heading-letter-spacing, -0.02em);
	color: var(--text-h);
}

.code-badge {
	display: inline-flex;
	align-items: center;
	padding: 0.15rem 0.5rem;
	border-radius: var(--radius-sm);
	border: 1px solid color-mix(in srgb, var(--border) 80%, transparent);
	background: color-mix(in srgb, var(--code-bg) 80%, transparent);
	font-family: var(--mono);
	font-size: 0.78rem;
	line-height: 1.3;
	color: var(--text);
}

.header-actions {
	display: flex;
	align-items: center;
	justify-content: flex-end;
	flex-wrap: wrap;
	gap: var(--space-sm);
	flex-shrink: 0;
}

.header-actions-inline {
	display: flex;
	align-items: center;
	justify-content: flex-end;
	flex-wrap: wrap;
	gap: var(--space-sm);
}

.header-actions-menu {
	display: none;
}

@media (max-width: 640px) {
	.ui-page-header {
		gap: var(--space-sm);
	}

	.header-actions {
		gap: var(--space-xs);
	}

	.header-actions-inline.hide-on-mobile {
		display: none;
	}

	.header-actions-menu {
		display: inline-flex;
	}
}

@media (max-height: 680px) {
	.ui-page-header {
		min-height: 2.1rem;
		padding: var(--space-xs) 0;
		gap: var(--space-sm);
	}

	.page-icon {
		font-size: 1rem;
	}

	.page-title {
		font-size: 1.15rem;
		line-height: 1.2;
	}
}
</style>
