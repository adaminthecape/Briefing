<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';

defineOptions({
	inheritAttrs: false,
});

const props = withDefaults(
	defineProps<{
		text: string;
		position?: 'top' | 'bottom' | 'left' | 'right';
	}>(),
	{
		position: 'top',
	},
);

const wrapRef = ref<HTMLElement | null>(null);
const tooltipRef = ref<HTMLElement | null>(null);
const isHovered = ref(false);
const isFocused = ref(false);
const coords = ref<{ top: number; left: number } | null>(null);

const isVisible = computed(() => Boolean(props.text) && (isHovered.value || isFocused.value));

const tooltipStyle = computed(() => {
	if (!coords.value) {
		return {
			top: '-9999px',
			left: '-9999px',
			visibility: 'hidden' as const,
		};
	}
	return {
		top: `${coords.value.top}px`,
		left: `${coords.value.left}px`,
		visibility: 'visible' as const,
	};
});

function updatePosition(): void {
	if (!wrapRef.value || !tooltipRef.value) {
		return;
	}

	const triggerRect = wrapRef.value.getBoundingClientRect();
	const tipRect = tooltipRef.value.getBoundingClientRect();
	const gap = 6;
	const pad = 8;

	let top = 0;
	let left = 0;

	switch (props.position) {
		case 'bottom':
			left = triggerRect.left + triggerRect.width / 2 - tipRect.width / 2;
			top = triggerRect.bottom + gap;
			if (top + tipRect.height > window.innerHeight - pad) {
				top = triggerRect.top - tipRect.height - gap;
			}
			break;
		case 'left':
			left = triggerRect.left - tipRect.width - gap;
			top = triggerRect.top + triggerRect.height / 2 - tipRect.height / 2;
			if (left < pad) {
				left = triggerRect.right + gap;
			}
			break;
		case 'right':
			left = triggerRect.right + gap;
			top = triggerRect.top + triggerRect.height / 2 - tipRect.height / 2;
			if (left + tipRect.width > window.innerWidth - pad) {
				left = triggerRect.left - tipRect.width - gap;
			}
			break;
		case 'top':
		default:
			left = triggerRect.left + triggerRect.width / 2 - tipRect.width / 2;
			top = triggerRect.top - tipRect.height - gap;
			if (top < pad) {
				top = triggerRect.bottom + gap;
			}
			break;
	}

	left = Math.max(pad, Math.min(left, window.innerWidth - tipRect.width - pad));
	top = Math.max(pad, Math.min(top, window.innerHeight - tipRect.height - pad));

	coords.value = { top, left };
}

function attachListeners(): void {
	window.addEventListener('scroll', updatePosition, true);
	window.addEventListener('resize', updatePosition);
}

function detachListeners(): void {
	window.removeEventListener('scroll', updatePosition, true);
	window.removeEventListener('resize', updatePosition);
}

watch(
	[isVisible, () => props.text, () => props.position],
	async ([visible]) => {
		if (typeof window === 'undefined') {
			return;
		}
		if (!visible) {
			coords.value = null;
			detachListeners();
			return;
		}
		await nextTick();
		if (isVisible.value) {
			updatePosition();
			attachListeners();
		}
	},
	{ immediate: true },
);

onBeforeUnmount(() => {
	if (typeof window !== 'undefined') {
		detachListeners();
	}
});
</script>

<template>
	<span
		ref="wrapRef"
		v-bind="$attrs"
		class="ui-tooltip-wrap"
		@mouseenter="isHovered = true"
		@mouseleave="isHovered = false"
		@focusin="isFocused = true"
		@focusout="isFocused = false"
	>
		<slot />
	</span>
	<Teleport to="body">
		<span
			v-if="isVisible"
			ref="tooltipRef"
			role="tooltip"
			class="ui-tooltip"
			:style="tooltipStyle"
		>
			{{ text }}
		</span>
	</Teleport>
</template>

<style scoped>
.ui-tooltip-wrap {
	position: relative;
	display: inline-flex;
	align-items: center;
}

.ui-tooltip {
	position: fixed;
	z-index: 200;
	padding: var(--space-xs) var(--space-sm);
	border: 1px solid var(--border);
	border-radius: var(--radius-sm);
	background: var(--code-bg);
	color: var(--text-h);
	font-family: var(--sans);
	font-size: 0.75rem;
	line-height: 1.3;
	white-space: nowrap;
	box-shadow: var(--shadow);
	pointer-events: none;
}
</style>
