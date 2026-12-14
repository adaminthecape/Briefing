<script setup lang="ts">
import { onBeforeUnmount, watch } from 'vue';
import UiButton from '@/components/ui/UiButton.vue';

const props = withDefaults(
	defineProps<{
		open: boolean;
		persistent?: boolean;
		title?: string;
		logoSrc?: string;
		logoAlt?: string;
		ariaLabel?: string;
	}>(),
	{
		persistent: false,
		title: '',
		logoSrc: '',
		logoAlt: 'App logo',
		ariaLabel: 'Application sidebar',
	},
);

const emit = defineEmits<{
	close: [];
}>();

function onKeydown(event: KeyboardEvent): void {
	if (event.key === 'Escape' && props.open && !props.persistent) {
		emit('close');
	}
}

watch(
	() => props.open && !props.persistent,
	(active) => {
		if (typeof document === 'undefined') {
			return;
		}
		if (active) {
			document.addEventListener('keydown', onKeydown);
		} else {
			document.removeEventListener('keydown', onKeydown);
		}
	},
	{ immediate: true },
);

onBeforeUnmount(() => {
	if (typeof document !== 'undefined') {
		document.removeEventListener('keydown', onKeydown);
	}
});
</script>

<template>
	<Transition name="sidebar-backdrop-fade">
		<div
			v-if="open && !persistent"
			class="sidebar-backdrop"
			aria-hidden="true"
			@click="emit('close')"
		/>
	</Transition>
	<Transition :name="persistent ? 'sidebar-slide' : 'sidebar-drawer'">
		<aside
			v-if="open"
			class="ui-sidebar-drawer"
			:class="{ overlay: !persistent }"
			:aria-label="ariaLabel"
		>
			<header class="sidebar-header">
				<slot name="header">
					<div class="brand">
						<img v-if="logoSrc" :src="logoSrc" :alt="logoAlt" class="brand-logo" />
						<span v-if="title" class="brand-title">{{ title }}</span>
					</div>
				</slot>
				<UiButton
					variant="ghost"
					size="xs"
					icon="close"
					class="close-btn"
					aria-label="Close sidebar"
					tooltip="Close sidebar"
					tooltip-position="left"
					@click="emit('close')"
				/>
			</header>

			<div class="sidebar-body">
				<slot />
			</div>

			<footer v-if="$slots.footer" class="sidebar-footer">
				<slot name="footer" />
			</footer>
		</aside>
	</Transition>
</template>

<style scoped>
.ui-sidebar-drawer {
	position: sticky;
	top: 0;
	height: 100svh;
	width: 280px;
	flex-shrink: 0;
	display: flex;
	flex-direction: column;
	background: var(--bg);
	border-right: 1px solid var(--border);
	box-sizing: border-box;
	text-align: left;
	overflow: hidden;
}

.ui-sidebar-drawer.overlay {
	position: fixed;
	top: 0;
	left: 0;
	bottom: 0;
	z-index: 50;
	width: min(85vw, 300px);
	height: 100dvh;
	box-shadow: var(--shadow);
}

.sidebar-backdrop {
	position: fixed;
	inset: 0;
	z-index: 45;
	background: rgba(0, 0, 0, 0.45);
}

.sidebar-header {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 0.5rem;
	padding: 0.6rem 0.75rem;
	border-bottom: 1px solid var(--border);
}

.brand {
	display: flex;
	align-items: center;
	gap: 0.6rem;
	min-width: 0;
}

.brand-logo {
	width: 24px;
	height: 24px;
	flex-shrink: 0;
}

.brand-title {
	font-size: 1rem;
	font-weight: 600;
	color: var(--text-h);
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

.close-btn {
	width: 1.75rem;
	height: 1.75rem;
	padding: 0;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	border-radius: var(--radius-md);
	border: 1px solid var(--border);
	background: transparent;
	color: var(--text-h);
	cursor: pointer;
	flex-shrink: 0;
}

.close-btn:hover {
	border-color: var(--accent-border);
	background: var(--accent-bg);
}

.sidebar-body {
	flex: 1;
	overflow-y: auto;
	padding: 0.65rem 0.6rem;
	display: flex;
	flex-direction: column;
	gap: 0.45rem;
}

.sidebar-footer {
	padding: 0.55rem 0.6rem;
	border-top: 1px solid var(--border);
}

.sidebar-slide-enter-active,
.sidebar-slide-leave-active {
	transition:
		margin-left 0.22s ease,
		opacity 0.22s ease;
}

.sidebar-slide-enter-from,
.sidebar-slide-leave-to {
	margin-left: -280px;
	opacity: 0;
}

.sidebar-drawer-enter-active,
.sidebar-drawer-leave-active {
	transition: transform 0.22s ease;
}

.sidebar-drawer-enter-from,
.sidebar-drawer-leave-to {
	transform: translateX(-100%);
}

.sidebar-backdrop-fade-enter-active,
.sidebar-backdrop-fade-leave-active {
	transition: opacity 0.22s ease;
}

.sidebar-backdrop-fade-enter-from,
.sidebar-backdrop-fade-leave-to {
	opacity: 0;
}
</style>
