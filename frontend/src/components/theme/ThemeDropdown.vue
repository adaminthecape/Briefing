<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue';
import {
	resolveTheme,
	THEME_PRESETS,
	type ThemeColors,
} from '@core/config/theme.js';
import AppIcon from '@/components/common/AppIcon.vue';
import UiBadge from '@/components/ui/UiBadge.vue';
import UiButton from '@/components/ui/UiButton.vue';
import { ensureSettingsLoaded } from '@/state/settingsState.js';
import { useThemeState } from '@/state/themeState.js';

interface ThemeOption {
	id: string;
	value: string;
	label: string;
	badge: string;
	colors: ThemeColors;
	isSaved: boolean;
}

const SAVED_PREFIX = 'saved:';

withDefaults(
	defineProps<{
		label?: string;
		ariaLabel?: string;
		disabled?: boolean;
		align?: 'left' | 'right';
	}>(),
	{
		label: undefined,
		ariaLabel: 'Select theme',
		disabled: false,
		align: 'right',
	},
);

const {
	presets,
	resolvedTheme,
	activePresetName,
	colorOverrides,
	savedThemes,
	saving,
	selectPreset,
	applySavedTheme,
} = useThemeState();

const open = ref(false);
const rootRef = ref<HTMLElement | null>(null);
const panelRef = ref<HTMLElement | null>(null);
const openUpward = ref(false);
const panelMaxHeight = ref<string | undefined>(undefined);

const hasOverrides = computed(() => Object.keys(colorOverrides.value).length > 0);

const activeLabel = computed(() => {
	const preset = THEME_PRESETS[activePresetName.value];
	return preset?.label ?? activePresetName.value;
});

const builtInOptions = computed<ThemeOption[]>(() =>
	presets.map((preset) => ({
		id: preset.name,
		value: preset.name,
		label: preset.label,
		badge: preset.scheme,
		colors: preset.colors,
		isSaved: false,
	})),
);

const savedOptions = computed<ThemeOption[]>(() =>
	Object.entries(savedThemes.value).map(([id, entry]) => ({
		id,
		value: `${SAVED_PREFIX}${id}`,
		label: entry.label,
		badge: 'Custom',
		colors: resolveTheme(entry.theme).colors,
		isSaved: true,
	})),
);

function updatePlacement(): void {
	if (!rootRef.value || typeof window === 'undefined') {
		return;
	}
	const rect = rootRef.value.getBoundingClientRect();
	const spaceBelow = window.innerHeight - rect.bottom;
	const spaceAbove = rect.top;
	const desiredHeight = panelRef.value ? Math.min(panelRef.value.scrollHeight, 352) : 352;
	const shouldOpenUpward = spaceBelow < desiredHeight + 16 && spaceAbove > spaceBelow;
	openUpward.value = shouldOpenUpward;
	const available = shouldOpenUpward ? spaceAbove : spaceBelow;
	panelMaxHeight.value = `${Math.max(140, Math.floor(available - 16))}px`;
}

function toggleMenu(): void {
	open.value = !open.value;
	if (open.value) {
		void nextTick(updatePlacement);
	}
}

function closeMenu(): void {
	open.value = false;
}

function selectOption(option: ThemeOption): void {
	closeMenu();
	if (option.isSaved) {
		void applySavedTheme(option.id);
		return;
	}
	void selectPreset(option.value);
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

function handleResize(): void {
	if (open.value) {
		updatePlacement();
	}
}

onMounted(() => {
	void ensureSettingsLoaded();
	document.addEventListener('pointerdown', handlePointerDown);
	window.addEventListener('keydown', handleKeydown);
	window.addEventListener('resize', handleResize);
});

onUnmounted(() => {
	document.removeEventListener('pointerdown', handlePointerDown);
	window.removeEventListener('keydown', handleKeydown);
	window.removeEventListener('resize', handleResize);
});
</script>

<template>
	<div ref="rootRef" class="theme-dropdown">
		<span v-if="label" class="theme-dropdown-field-label">{{ label }}</span>

		<UiButton
			variant="secondary"
			size="sm"
			:disabled="disabled || saving"
			:aria-label="ariaLabel"
			aria-haspopup="listbox"
			:aria-expanded="open"
			class="theme-dropdown-trigger"
			@click="toggleMenu"
		>
			<span class="theme-trigger-content">
				<span class="theme-swatch-stack" aria-hidden="true">
					<span
						class="theme-swatch-dot"
						:style="{ backgroundColor: resolvedTheme.colors.background }"
					/>
					<span
						class="theme-swatch-dot"
						:style="{ backgroundColor: resolvedTheme.colors.surface }"
					/>
					<span
						class="theme-swatch-dot"
						:style="{ backgroundColor: resolvedTheme.colors.accent }"
					/>
				</span>
				<span class="theme-trigger-label">{{ activeLabel }}</span>
				<AppIcon
					:name="open ? 'chevron-up' : 'chevron-down'"
					class="theme-trigger-chevron"
					aria-hidden="true"
				/>
			</span>
		</UiButton>

		<div
			v-if="open"
			ref="panelRef"
			class="theme-dropdown-panel"
			:class="[`align-${align}`, { 'open-upward': openUpward }]"
			:style="panelMaxHeight ? { maxHeight: panelMaxHeight } : undefined"
			role="listbox"
			:aria-label="ariaLabel"
		>
			<div v-if="savedOptions.length > 0" class="theme-group-label">
				Built-in Themes
			</div>

			<UiButton
				v-for="option in builtInOptions"
				:key="option.value"
				role="option"
				:aria-selected="option.id === activePresetName"
				variant="ghost"
				size="sm"
				align="start"
				block
				:active="option.id === activePresetName"
				class="theme-option-btn"
				@click="selectOption(option)"
			>
				<span class="theme-option-row">
					<span class="theme-swatch-bar" aria-hidden="true">
						<span
							class="theme-swatch-chip"
							:style="{ backgroundColor: option.colors.background }"
						/>
						<span
							class="theme-swatch-chip"
							:style="{ backgroundColor: option.colors.surface }"
						/>
						<span
							class="theme-swatch-chip"
							:style="{ backgroundColor: option.colors.accent }"
						/>
						<span
							class="theme-swatch-chip"
							:style="{ backgroundColor: option.colors.heading }"
						/>
					</span>

					<span class="theme-option-text">
						<span class="theme-option-name">{{ option.label }}</span>
					</span>

					<UiBadge
						v-if="option.id === activePresetName && hasOverrides"
						variant="accent"
						class="theme-option-badge"
					>
						Custom
					</UiBadge>
					<UiBadge v-else class="theme-option-badge">
						{{ option.badge }}
					</UiBadge>

					<AppIcon
						v-if="option.id === activePresetName"
						name="check"
						class="theme-option-check"
						aria-hidden="true"
					/>
				</span>
			</UiButton>

			<template v-if="savedOptions.length > 0">
				<div class="theme-group-divider" />
				<div class="theme-group-label">Saved Themes</div>
				<UiButton
					v-for="option in savedOptions"
					:key="option.value"
					role="option"
					:aria-selected="false"
					variant="ghost"
					size="sm"
					align="start"
					block
					class="theme-option-btn"
					@click="selectOption(option)"
				>
					<span class="theme-option-row">
						<span class="theme-swatch-bar" aria-hidden="true">
							<span
								class="theme-swatch-chip"
								:style="{ backgroundColor: option.colors.background }"
							/>
							<span
								class="theme-swatch-chip"
								:style="{ backgroundColor: option.colors.surface }"
							/>
							<span
								class="theme-swatch-chip"
								:style="{ backgroundColor: option.colors.accent }"
							/>
							<span
								class="theme-swatch-chip"
								:style="{ backgroundColor: option.colors.heading }"
							/>
						</span>

						<span class="theme-option-text">
							<span class="theme-option-name">{{ option.label }}</span>
						</span>

						<UiBadge class="theme-option-badge">{{ option.badge }}</UiBadge>
					</span>
				</UiButton>
			</template>
		</div>
	</div>
</template>

<style scoped>
.theme-dropdown {
	position: relative;
	display: inline-flex;
	flex-direction: column;
	gap: var(--space-xs);
}

.theme-dropdown-field-label {
	font-size: 0.85rem;
	font-weight: 500;
	color: var(--text-h);
}

.theme-trigger-content {
	display: inline-flex;
	align-items: center;
	gap: var(--space-sm);
	min-width: 0;
}

.theme-swatch-stack {
	display: inline-flex;
	align-items: center;
	flex-shrink: 0;
}

.theme-swatch-dot {
	width: 0.75rem;
	height: 0.75rem;
	border-radius: var(--radius-pill);
	border: 1px solid color-mix(in srgb, var(--border) 85%, transparent);
	box-sizing: border-box;
}

.theme-swatch-dot + .theme-swatch-dot {
	margin-left: -0.25rem;
}

.theme-trigger-label {
	font-weight: 500;
	color: var(--text-h);
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

.theme-trigger-chevron {
	font-size: 0.72rem;
	color: var(--text);
	opacity: 0.75;
	flex-shrink: 0;
}

.theme-dropdown-panel {
	position: absolute;
	top: calc(100% + var(--space-xs));
	z-index: 50;
	min-width: max(100%, 16.5rem);
	max-width: calc(100vw - 2rem);
	max-height: min(22rem, 65vh);
	overflow-y: auto;
	display: flex;
	flex-direction: column;
	gap: 0.15rem;
	padding: var(--space-xs);
	border-radius: var(--radius-md);
	border: 1px solid var(--border);
	background: var(--bg);
	box-shadow: var(--shadow);
}

.theme-dropdown-panel.open-upward {
	top: auto;
	bottom: calc(100% + var(--space-xs));
}

.theme-dropdown-panel.align-right {
	right: 0;
}

.theme-dropdown-panel.align-left {
	left: 0;
}

.theme-group-label {
	padding: var(--space-xs) var(--space-sm);
	font-size: 0.72rem;
	font-weight: 600;
	text-transform: uppercase;
	letter-spacing: 0.04em;
	color: var(--text);
	opacity: 0.75;
}

.theme-group-divider {
	height: 1px;
	margin: var(--space-xs) 0;
	background: color-mix(in srgb, var(--border) 60%, transparent);
}

.theme-option-btn {
	width: 100%;
}

.theme-option-row {
	display: flex;
	align-items: center;
	gap: var(--space-sm);
	width: 100%;
	min-width: 0;
}

.theme-swatch-bar {
	display: inline-flex;
	align-items: center;
	border-radius: var(--radius-sm);
	overflow: hidden;
	border: 1px solid color-mix(in srgb, var(--border) 85%, transparent);
	flex-shrink: 0;
}

.theme-swatch-chip {
	width: 0.65rem;
	height: 1rem;
}

.theme-option-text {
	flex: 1;
	min-width: 0;
	text-align: left;
}

.theme-option-name {
	display: block;
	font-weight: 500;
	color: var(--text-h);
	white-space: nowrap;
	overflow: hidden;
	text-overflow: ellipsis;
}

.theme-option-badge {
	flex-shrink: 0;
	text-transform: capitalize;
}

.theme-option-check {
	color: var(--accent);
	font-size: 0.8rem;
	flex-shrink: 0;
}
</style>
