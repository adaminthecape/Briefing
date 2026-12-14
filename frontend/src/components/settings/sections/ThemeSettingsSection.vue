<script setup lang="ts">
import type {
	SavedTheme,
	ThemeColorKey,
	ThemeColors,
	ThemeFontFamily,
	ThemeFontSize,
	ThemePaddingSize,
	ThemePreset,
	ThemeRadiusPreset,
} from '@core/config/theme.js';
import ThemePresetPicker from '@/components/theme/ThemePresetPicker.vue';
import ThemeColorEditor from '@/components/theme/ThemeColorEditor.vue';
import ThemeStyleEditor from '@/components/theme/ThemeStyleEditor.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiHeading from '@/components/ui/UiHeading.vue';

defineProps<{
	presets: readonly ThemePreset[];
	activePresetName: string;
	colors: ThemeColors;
	colorOverrides: Partial<ThemeColors>;
	hasOverrides: boolean;
	radius: ThemeRadiusPreset;
	fontFamily: ThemeFontFamily;
	fontSize: ThemeFontSize;
	padding: ThemePaddingSize;
	savedThemes: Record<string, SavedTheme>;
	disabled: boolean;
}>();

const emit = defineEmits<{
	selectPreset: [name: string];
	changeColor: [key: ThemeColorKey, value: string];
	clearColor: [key: ThemeColorKey];
	changeRadius: [value: ThemeRadiusPreset];
	changeFontFamily: [value: ThemeFontFamily];
	changeFontSize: [value: ThemeFontSize];
	changePadding: [value: ThemePaddingSize];
	saveTheme: [label: string];
	applySavedTheme: [id: string];
	deleteSavedTheme: [id: string];
	reset: [];
}>();
</script>

<template>
	<UiCard padding="md">
		<section class="theme-section" aria-labelledby="theme-section-heading">
			<div class="theme-section-header">
				<UiHeading
					id="theme-section-heading"
					:level="2"
					subtitle="Choose a preset or customize individual colours, typography, and spacing. Changes save automatically."
				>
					Theme &amp; Appearance
				</UiHeading>
				<UiButton
					variant="secondary"
					size="sm"
					icon="reset"
					:disabled="disabled"
					@click="emit('reset')"
				>
					Reset to Default
				</UiButton>
			</div>

			<ThemePresetPicker
				:presets="presets"
				:active-preset-name="activePresetName"
				:has-overrides="hasOverrides"
				:saved-themes="savedThemes"
				:disabled="disabled"
				@select="emit('selectPreset', $event)"
				@save="emit('saveTheme', $event)"
				@apply-saved="emit('applySavedTheme', $event)"
				@delete-saved="emit('deleteSavedTheme', $event)"
			/>

			<ThemeColorEditor
				:colors="colors"
				:overrides="colorOverrides"
				:disabled="disabled"
				@change="(key, value) => emit('changeColor', key, value)"
				@clear="emit('clearColor', $event)"
			/>

			<ThemeStyleEditor
				:radius="radius"
				:font-family="fontFamily"
				:font-size="fontSize"
				:padding="padding"
				:disabled="disabled"
				@change-radius="emit('changeRadius', $event)"
				@change-font-family="emit('changeFontFamily', $event)"
				@change-font-size="emit('changeFontSize', $event)"
				@change-padding="emit('changePadding', $event)"
			/>

			<slot />
		</section>
	</UiCard>
</template>

<style scoped>
.theme-section {
	display: flex;
	flex-direction: column;
	gap: var(--space-lg);
}

.theme-section-header {
	display: flex;
	flex-wrap: wrap;
	align-items: flex-start;
	justify-content: space-between;
	gap: var(--space-sm);
}
</style>
