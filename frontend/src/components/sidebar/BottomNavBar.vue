<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import AppIcon from '@/components/common/AppIcon.vue';
import { APP_META } from '@/config/appMeta.js';
import type { AppIconName } from '@/services/icons.js';
import UiButton from '@/components/ui/UiButton.vue';
import UiTooltip from '@/components/ui/UiTooltip.vue';
import type { NavigationHistoryEntry } from '@/state/navigationHistory.js';

export interface BottomNavBreadcrumbItem {
	id: string;
	label: string;
	icon: AppIconName;
	clickable: boolean;
	active: boolean;
	collapsible?: boolean;
}

const LONG_PRESS_MS = 450;
const TOUCH_MOVE_THRESHOLD_PX = 10;

const props = withDefaults(
	defineProps<{
		showMenuButton: boolean;
		pulseMenuButton?: boolean;
		menuIconSrc?: string;
		breadcrumbs: readonly BottomNavBreadcrumbItem[];
		historyEntries: readonly NavigationHistoryEntry[];
	}>(),
	{
		pulseMenuButton: false,
		menuIconSrc: APP_META.logoSrc,
	},
);

const emit = defineEmits<{
	openMenu: [];
	selectCrumb: [id: string];
	back: [];
	selectHistory: [index: number];
}>();

const isKeyboardOpen = ref(false);
const listRef = ref<HTMLOListElement | null>(null);
const historyControlRef = ref<HTMLElement | null>(null);
const collapsedCount = ref(0);
const isHistoryOpen = ref(false);

const hasHistory = computed(() => props.historyEntries.length > 0);

const collapsibleIndices = computed(() => {
	const indices: number[] = [];
	props.breadcrumbs.forEach((crumb, index) => {
		if (!crumb.active && crumb.collapsible) {
			indices.push(index);
		}
	});
	return indices;
});

function isCrumbCollapsed(index: number): boolean {
	const pos = collapsibleIndices.value.indexOf(index);
	return pos !== -1 && pos < collapsedCount.value;
}

function hasCrumbOverflow(): boolean {
	if (!listRef.value) {
		return false;
	}
	if (listRef.value.scrollWidth > listRef.value.clientWidth + 1) {
		return true;
	}
	const activeLabel = listRef.value.querySelector('.breadcrumb-item.is-active .crumb-label');
	if (activeLabel instanceof HTMLElement) {
		return activeLabel.scrollWidth > activeLabel.clientWidth + 1;
	}
	return false;
}

let fitRunId = 0;
async function updateCrumbFit(): Promise<void> {
	const runId = ++fitRunId;
	collapsedCount.value = 0;
	await nextTick();
	if (runId !== fitRunId || !listRef.value) {
		return;
	}
	const maxCollapses = collapsibleIndices.value.length;
	while (collapsedCount.value < maxCollapses && hasCrumbOverflow()) {
		collapsedCount.value += 1;
		await nextTick();
		if (runId !== fitRunId || !listRef.value) {
			return;
		}
	}
}

function handleCrumbClick(crumb: BottomNavBreadcrumbItem): void {
	if (crumb.active || !crumb.clickable) {
		return;
	}
	emit('selectCrumb', crumb.id);
}

let longPressTimer: ReturnType<typeof setTimeout> | null = null;
let longPressTriggered = false;
let touchStartX = 0;
let touchStartY = 0;

function clearLongPressTimer(): void {
	if (longPressTimer !== null) {
		clearTimeout(longPressTimer);
		longPressTimer = null;
	}
}

function closeHistoryMenu(): void {
	isHistoryOpen.value = false;
}

function toggleHistoryMenu(): void {
	if (!hasHistory.value) {
		return;
	}
	isHistoryOpen.value = !isHistoryOpen.value;
}

function handleBackPointerDown(event: PointerEvent): void {
	if (!hasHistory.value || event.pointerType !== 'touch') {
		return;
	}
	clearLongPressTimer();
	longPressTriggered = false;
	touchStartX = event.clientX;
	touchStartY = event.clientY;
	longPressTimer = setTimeout(() => {
		longPressTimer = null;
		longPressTriggered = true;
		isHistoryOpen.value = true;
	}, LONG_PRESS_MS);
}

function handleBackPointerMove(event: PointerEvent): void {
	if (longPressTimer === null) {
		return;
	}
	const dx = event.clientX - touchStartX;
	const dy = event.clientY - touchStartY;
	if (Math.hypot(dx, dy) > TOUCH_MOVE_THRESHOLD_PX) {
		clearLongPressTimer();
	}
}

function handleBackPointerUp(): void {
	clearLongPressTimer();
}

function handleBackClick(): void {
	if (!hasHistory.value) {
		return;
	}
	if (longPressTriggered) {
		longPressTriggered = false;
		return;
	}
	closeHistoryMenu();
	emit('back');
}

function handleBackContextMenu(): void {
	if (!hasHistory.value) {
		return;
	}
	if (longPressTriggered) {
		return;
	}
	isHistoryOpen.value = true;
}

function handleSelectHistoryItem(index: number): void {
	closeHistoryMenu();
	emit('selectHistory', index);
}

function handleDocumentPointerDown(event: PointerEvent): void {
	if (!isHistoryOpen.value) {
		return;
	}
	const target = event.target;
	if (
		target instanceof Node &&
		historyControlRef.value &&
		!historyControlRef.value.contains(target)
	) {
		closeHistoryMenu();
	}
}

function handleWindowKeydown(event: KeyboardEvent): void {
	if (isHistoryOpen.value && event.key === 'Escape') {
		closeHistoryMenu();
	}
}

function isEditableElement(el: Element | null): boolean {
	if (!el || !(el instanceof HTMLElement)) {
		return false;
	}
	const tag = el.tagName;
	return tag === 'INPUT' || tag === 'TEXTAREA' || el.isContentEditable;
}

function updateKeyboardState(): void {
	if (typeof window === 'undefined' || !window.visualViewport) {
		isKeyboardOpen.value = false;
		return;
	}
	const viewport = window.visualViewport;
	const heightRatio = viewport.height / Math.max(window.innerHeight, 1);
	const heightDiff = window.innerHeight - viewport.height;
	const shrunk = heightRatio < 0.78 && heightDiff > 120;
	isKeyboardOpen.value = shrunk && isEditableElement(document.activeElement);
}

let resizeObserver: ResizeObserver | null = null;
let lastMeasuredWidth = -1;
let resizeRafId: number | null = null;

function scheduleResizeFit(): void {
	if (!listRef.value) {
		return;
	}
	const width = listRef.value.clientWidth;
	if (Math.abs(width - lastMeasuredWidth) < 1) {
		return;
	}
	lastMeasuredWidth = width;
	if (resizeRafId !== null) {
		cancelAnimationFrame(resizeRafId);
	}
	resizeRafId = requestAnimationFrame(() => {
		resizeRafId = null;
		void updateCrumbFit();
	});
}

watch(
	() => [props.breadcrumbs, props.showMenuButton] as const,
	() => {
		lastMeasuredWidth = listRef.value?.clientWidth ?? -1;
		void updateCrumbFit();
	},
	{ deep: true },
);

watch(
	() => props.historyEntries.length,
	(len) => {
		if (len === 0) {
			closeHistoryMenu();
		}
	},
);

onMounted(() => {
	if (typeof window !== 'undefined') {
		window.visualViewport?.addEventListener('resize', updateKeyboardState);
		window.addEventListener('keydown', handleWindowKeydown);
		document.addEventListener('focusin', updateKeyboardState);
		document.addEventListener('focusout', updateKeyboardState);
		document.addEventListener('pointerdown', handleDocumentPointerDown);
	}
	if (typeof ResizeObserver !== 'undefined' && listRef.value) {
		lastMeasuredWidth = listRef.value.clientWidth;
		resizeObserver = new ResizeObserver(() => {
			scheduleResizeFit();
		});
		resizeObserver.observe(listRef.value);
	}
	void updateCrumbFit();
});

onBeforeUnmount(() => {
	clearLongPressTimer();
	if (resizeRafId !== null) {
		cancelAnimationFrame(resizeRafId);
		resizeRafId = null;
	}
	resizeObserver?.disconnect();
	if (typeof window !== 'undefined') {
		window.visualViewport?.removeEventListener('resize', updateKeyboardState);
		window.removeEventListener('keydown', handleWindowKeydown);
		document.removeEventListener('focusin', updateKeyboardState);
		document.removeEventListener('focusout', updateKeyboardState);
		document.removeEventListener('pointerdown', handleDocumentPointerDown);
	}
});
</script>

<template>
	<nav
		v-show="!isKeyboardOpen"
		class="bottom-nav-bar"
		aria-label="Bottom navigation"
	>
		<UiTooltip v-if="showMenuButton" text="Menu">
			<button
				type="button"
				class="menu-btn"
				:class="{ 'is-pulsing': pulseMenuButton }"
				aria-label="Open navigation menu"
				@click="emit('openMenu')"
			>
				<img :src="menuIconSrc" alt="" class="menu-btn-logo" />
			</button>
		</UiTooltip>

		<ol ref="listRef" class="breadcrumb-list">
			<li
				v-for="(crumb, index) in breadcrumbs"
				:key="crumb.id"
				class="breadcrumb-item"
				:class="{
					'is-active': crumb.active,
					'is-collapsed': isCrumbCollapsed(index),
				}"
			>
				<AppIcon
					v-if="index > 0"
					name="chevron-right"
					class="breadcrumb-sep"
					aria-hidden="true"
				/>
				<UiButton
					variant="ghost"
					size="sm"
					:active="crumb.active"
					class="breadcrumb-btn"
					:aria-current="crumb.active ? 'page' : undefined"
					:aria-label="crumb.label"
					:title="isCrumbCollapsed(index) ? crumb.label : undefined"
					@click="handleCrumbClick(crumb)"
				>
					<AppIcon :name="crumb.icon" class="crumb-icon" />
					<span v-if="!isCrumbCollapsed(index)" class="crumb-label">{{ crumb.label }}</span>
				</UiButton>
			</li>
		</ol>

		<slot name="actions" />

		<div ref="historyControlRef" class="history-control">
			<div
				v-if="isHistoryOpen && hasHistory"
				class="history-dropdown"
				role="menu"
				aria-label="Navigation history"
			>
				<div class="history-dropdown-header">Recent History</div>
				<UiButton
					v-for="(entry, index) in historyEntries"
					:key="entry.id"
					role="menuitem"
					variant="ghost"
					size="sm"
					align="start"
					block
					:icon="entry.icon"
					class="history-item-btn"
					:title="entry.description"
					@click="handleSelectHistoryItem(index)"
				>
					<span class="history-item-label">{{ entry.description }}</span>
				</UiButton>
			</div>

			<div class="history-split-btn" role="group" aria-label="Back navigation">
				<UiButton
					variant="secondary"
					size="sm"
					icon="arrow-left"
					class="back-btn"
					:disabled="!hasHistory"
					aria-label="Go back"
					:title="hasHistory ? 'Go back' : 'No history'"
					@pointerdown="handleBackPointerDown"
					@pointermove="handleBackPointerMove"
					@pointerup="handleBackPointerUp"
					@pointercancel="handleBackPointerUp"
					@contextmenu.prevent="handleBackContextMenu"
					@click="handleBackClick"
				/>
				<UiButton
					variant="secondary"
					size="sm"
					icon="chevron-up"
					class="history-menu-btn"
					:disabled="!hasHistory"
					:active="isHistoryOpen"
					aria-label="Navigation history"
					aria-haspopup="menu"
					:aria-expanded="isHistoryOpen"
					:title="hasHistory ? 'Navigation history' : 'No history'"
					@click="toggleHistoryMenu"
				/>
			</div>
		</div>
	</nav>
</template>

<style scoped>
.bottom-nav-bar {
	position: sticky;
	bottom: 0;
	z-index: 35;
	display: flex;
	align-items: center;
	gap: 8px;
	height: 44px;
	min-height: 44px;
	padding: 0 10px;
	background: var(--bg);
	border-top: 1px solid var(--border);
	box-sizing: border-box;
	flex-shrink: 0;
	user-select: none;
	-webkit-user-select: none;
}

.menu-btn {
	position: relative;
	display: inline-flex;
	align-items: center;
	justify-content: center;
	width: 32px;
	height: 32px;
	padding: 0;
	border: none;
	border-radius: 8px;
	background: transparent;
	cursor: pointer;
	flex-shrink: 0;
	user-select: none;
	-webkit-user-select: none;
	transition:
		box-shadow 0.15s ease,
		transform 0.15s ease;
}

.menu-btn:hover {
	box-shadow: 0 0 0 3px var(--accent-bg);
}

.menu-btn:active {
	transform: scale(0.95);
}

.menu-btn:focus-visible {
	outline: 2px solid var(--accent);
	outline-offset: 2px;
}

.menu-btn-logo {
	width: 100%;
	height: 100%;
	display: block;
}

.menu-btn.is-pulsing::after {
	content: '';
	position: absolute;
	inset: -4px;
	border: 2px solid var(--accent);
	border-radius: calc(var(--radius-md) + 4px);
	pointer-events: none;
	animation: menu-btn-pulse 1.6s ease-out infinite;
}

@keyframes menu-btn-pulse {
	0% {
		opacity: 0.9;
		transform: scale(0.9);
	}
	100% {
		opacity: 0;
		transform: scale(1.35);
	}
}

@media (prefers-reduced-motion: reduce) {
	.menu-btn.is-pulsing::after {
		animation: none;
		opacity: 0.7;
		transform: none;
	}
}

.breadcrumb-list {
	display: flex;
	align-items: center;
	gap: 4px;
	margin: 0;
	padding: 4px;
	list-style: none;
	min-width: 0;
	flex: 1;
	overflow: hidden;
}

.breadcrumb-item {
	display: flex;
	align-items: center;
	gap: 4px;
	min-width: 0;
	flex-shrink: 0;
}

.breadcrumb-item.is-active {
	flex: 1 1 auto;
	min-width: 0;
}

.breadcrumb-sep {
	font-size: 0.7rem;
	color: var(--text);
	opacity: 0.55;
	flex-shrink: 0;
}

.breadcrumb-btn {
	min-width: 0;
	max-width: 100%;
	user-select: none;
	-webkit-user-select: none;
}

.breadcrumb-btn.is-active {
	color: var(--text-h);
	font-weight: 600;
}

.crumb-icon {
	font-size: 0.85em;
	color: var(--accent);
	flex-shrink: 0;
}

.crumb-label {
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.history-control {
	position: relative;
	display: inline-flex;
	align-items: center;
	flex-shrink: 0;
}

.history-split-btn {
	display: inline-flex;
	align-items: center;
}

.back-btn {
	width: 30px;
	height: 32px;
	padding: 0;
	background: var(--code-bg);
	border-top-right-radius: 0;
	border-bottom-right-radius: 0;
	flex-shrink: 0;
	user-select: none;
	-webkit-user-select: none;
	touch-action: manipulation;
}

.history-menu-btn {
	width: 22px;
	height: 32px;
	padding: 0;
	margin-left: -1px;
	background: var(--code-bg);
	border-top-left-radius: 0;
	border-bottom-left-radius: 0;
	font-size: 0.7rem;
	flex-shrink: 0;
	user-select: none;
	-webkit-user-select: none;
	touch-action: manipulation;
}

.history-dropdown {
	position: absolute;
	bottom: calc(100% + var(--space-xs));
	right: 0;
	z-index: 50;
	min-width: 14rem;
	max-width: min(22rem, calc(100vw - 20px));
	max-height: min(60vh, 320px);
	overflow-y: auto;
	display: flex;
	flex-direction: column;
	gap: var(--space-xs);
	padding: var(--space-xs);
	border-radius: var(--radius-md);
	border: 1px solid var(--border);
	background: var(--bg);
	box-shadow: var(--shadow);
}

.history-dropdown-header {
	padding: 2px var(--space-sm);
	font-size: 0.72rem;
	font-weight: 600;
	color: var(--text);
	opacity: 0.7;
	text-transform: uppercase;
	letter-spacing: 0.04em;
}

.history-item-btn {
	min-width: 0;
}

.history-item-label {
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}
</style>
