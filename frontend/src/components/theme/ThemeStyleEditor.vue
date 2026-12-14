<script setup lang="ts">
import {
	THEME_FONT_OPTIONS,
	THEME_FONT_SIZE_OPTIONS,
	THEME_PADDING_OPTIONS,
	THEME_RADIUS_OPTIONS,
	type ThemeFontFamily,
	type ThemeFontSize,
	type ThemePaddingSize,
	type ThemeRadiusPreset,
} from '@core/config/theme.js';
import UiButton from '@/components/ui/UiButton.vue';

defineProps<{
	radius: ThemeRadiusPreset;
	fontFamily: ThemeFontFamily;
	fontSize: ThemeFontSize;
	padding: ThemePaddingSize;
	disabled: boolean;
}>();

const emit = defineEmits<{
	changeRadius: [value: ThemeRadiusPreset];
	changeFontFamily: [value: ThemeFontFamily];
	changeFontSize: [value: ThemeFontSize];
	changePadding: [value: ThemePaddingSize];
}>();

const radiusEntries = Object.entries(THEME_RADIUS_OPTIONS) as [
	ThemeRadiusPreset,
	{ label: string; scale: { md: string } },
][];
const fontEntries = Object.entries(THEME_FONT_OPTIONS) as [
	ThemeFontFamily,
	{ label: string; stack: string },
][];
const fontSizeEntries = Object.entries(THEME_FONT_SIZE_OPTIONS) as [
	ThemeFontSize,
	{ label: string; size: string },
][];
const paddingEntries = Object.entries(THEME_PADDING_OPTIONS) as [
	ThemePaddingSize,
	{ label: string; base: string },
][];
</script>

<template>
	<section class="style-editor" aria-labelledby="theme-style-heading">
		<div>
			<h2 id="theme-style-heading" class="style-heading">
				Typography, Corners &amp; Spacing
			</h2>
			<p class="style-subtitle">
				Adjust border radius, font family, base font size, and layout density across the app.
			</p>
		</div>

		<div class="style-grid">
			<div class="style-group">
				<span class="group-label">Border Radius</span>
				<div class="option-row">
					<UiButton
						v-for="[key, meta] in radiusEntries"
						:key="key"
						size="sm"
						:active="radius === key"
						:disabled="disabled"
						class="option-btn"
						@click="emit('changeRadius', key)"
					>
						<span
							class="radius-preview"
							:style="{ borderRadius: meta.scale.md }"
							aria-hidden="true"
						/>
						<span>{{ meta.label }}</span>
					</UiButton>
				</div>
			</div>

			<div class="style-group">
				<span class="group-label">Font Family</span>
				<div class="option-row">
					<UiButton
						v-for="[key, meta] in fontEntries"
						:key="key"
						size="sm"
						:active="fontFamily === key"
						:disabled="disabled"
						:label="meta.label"
						class="option-btn"
						:style="{ fontFamily: meta.stack }"
						@click="emit('changeFontFamily', key)"
					/>
				</div>
			</div>

			<div class="style-group">
				<span class="group-label">Font Size</span>
				<div class="option-row">
					<UiButton
						v-for="[key, meta] in fontSizeEntries"
						:key="key"
						size="sm"
						:active="fontSize === key"
						:disabled="disabled"
						:label="meta.label"
						class="option-btn"
						@click="emit('changeFontSize', key)"
					/>
				</div>
			</div>

			<div class="style-group">
				<span class="group-label">Padding &amp; Spacing</span>
				<div class="option-row">
					<UiButton
						v-for="[key, meta] in paddingEntries"
						:key="key"
						size="sm"
						:active="padding === key"
						:disabled="disabled"
						:label="meta.label"
						class="option-btn"
						@click="emit('changePadding', key)"
					/>
				</div>
			</div>
		</div>
	</section>
</template>

<style scoped>
.style-editor {
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
	text-align: left;
}

.style-heading {
	margin: 0;
	font-size: 1rem;
	font-weight: 600;
	color: var(--text-h);
}

.style-subtitle {
	margin: 0.2rem 0 0;
	font-size: 0.85rem;
	color: var(--text);
}

.style-grid {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(min(260px, 100%), 1fr));
	gap: var(--space-md);
}

.style-group {
	display: flex;
	flex-direction: column;
	gap: var(--space-sm);
	padding: var(--space-md);
	border: 1px solid var(--border);
	border-radius: var(--radius-md);
	background: var(--bg);
}

.group-label {
	font-size: 0.8rem;
	font-weight: 600;
	color: var(--text-h);
}

.option-row {
	display: flex;
	flex-wrap: wrap;
	gap: var(--space-xs);
}

.option-btn {
	display: inline-flex;
	align-items: center;
	gap: 0.4rem;
	padding: var(--space-xs) var(--space-sm);
	border: 1px solid var(--border);
	border-radius: var(--radius-sm);
	background: var(--bg);
	color: var(--text);
	font-size: 0.8rem;
	cursor: pointer;
	transition: border-color 0.15s ease, background-color 0.15s ease, color 0.15s ease;
}

.option-btn:hover:not(:disabled) {
	border-color: var(--accent-border);
	color: var(--text-h);
}

.option-btn.active {
	border-color: var(--accent-border);
	background: var(--accent-bg);
	color: var(--text-h);
	font-weight: 500;
}

.option-btn:disabled {
	opacity: 0.55;
	cursor: default;
}

.radius-preview {
	display: inline-block;
	width: 0.85rem;
	height: 0.85rem;
	border: 1.5px solid currentColor;
}
</style>
