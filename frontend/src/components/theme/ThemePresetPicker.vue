<script setup lang="ts">
import { computed, ref } from 'vue';
import { resolveTheme, type SavedTheme, type ThemePreset } from '@core/config/theme.js';
import DeleteButton from '@/components/common/DeleteButton.vue';
import ThemeOptionRow from '@/components/theme/ThemeOptionRow.vue';
import UiBadge from '@/components/ui/UiBadge.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiHeading from '@/components/ui/UiHeading.vue';
import UiInput from '@/components/ui/UiInput.vue';

const props = defineProps<{
	presets: readonly ThemePreset[];
	activePresetName: string;
	hasOverrides: boolean;
	savedThemes: Record<string, SavedTheme>;
	disabled: boolean;
}>();

const emit = defineEmits<{
	select: [presetName: string];
	save: [label: string];
	applySaved: [id: string];
	deleteSaved: [id: string];
}>();

const newThemeName = ref('');

const savedEntries = computed(() =>
	Object.entries(props.savedThemes).map(([id, entry]) => ({
		id,
		entry,
		resolved: resolveTheme(entry.theme),
	})),
);

function handleSave(): void {
	const trimmed = newThemeName.value.trim();
	if (!trimmed) {
		return;
	}
	emit('save', trimmed);
	newThemeName.value = '';
}
</script>

<template>
	<section class="presets-section" aria-labelledby="theme-presets-heading">
		<UiHeading
			id="theme-presets-heading"
			:level="3"
			subtitle="Click any built-in preset or saved custom theme to apply it."
		>
			Presets
		</UiHeading>

		<div class="presets-grid">
			<UiButton
				v-for="preset in presets"
				:key="preset.name"
				variant="secondary"
				layout="column"
				:active="preset.name === activePresetName"
				:disabled="disabled"
				class="preset-card"
				@click="emit('select', preset.name)"
			>
				<div class="preset-card-expanded">
					<div class="preset-card-top">
						<span class="preset-label">{{ preset.label }}</span>
						<UiBadge v-if="preset.name === activePresetName" variant="accent">
							{{ hasOverrides ? 'Customized' : 'Active' }}
						</UiBadge>
						<UiBadge v-else>{{ preset.scheme }}</UiBadge>
					</div>

					<div class="preset-swatches" aria-hidden="true">
						<span
							class="swatch"
							:style="{ backgroundColor: preset.colors.background }"
							title="Background"
						/>
						<span
							class="swatch"
							:style="{ backgroundColor: preset.colors.surface }"
							title="Surface"
						/>
						<span
							class="swatch"
							:style="{ backgroundColor: preset.colors.heading }"
							title="Heading"
						/>
						<span
							class="swatch"
							:style="{ backgroundColor: preset.colors.accent }"
							title="Accent"
						/>
						<span
							class="swatch"
							:style="{ backgroundColor: preset.colors.hover }"
							title="Hover"
						/>
					</div>
				</div>

				<ThemeOptionRow
					class="preset-card-compact"
					:label="preset.label"
					:colors="preset.colors"
					:badge="preset.name === activePresetName ? (hasOverrides ? 'Customized' : 'Active') : preset.scheme"
					:badge-variant="preset.name === activePresetName ? 'accent' : 'default'"
					:selected="preset.name === activePresetName"
				/>
			</UiButton>

			<div
				v-for="item in savedEntries"
				:key="`saved-${item.id}`"
				class="saved-preset-wrap"
			>
				<UiButton
					variant="secondary"
					layout="column"
					:disabled="disabled"
					class="preset-card saved-preset-card"
					@click="emit('applySaved', item.id)"
				>
					<div class="preset-card-expanded">
						<div class="preset-card-top saved-card-top">
							<span class="preset-label">{{ item.entry.label }}</span>
							<UiBadge>Custom</UiBadge>
						</div>

						<div class="preset-swatches" aria-hidden="true">
							<span
								class="swatch"
								:style="{ backgroundColor: item.resolved.colors.background }"
								title="Background"
							/>
							<span
								class="swatch"
								:style="{ backgroundColor: item.resolved.colors.surface }"
								title="Surface"
							/>
							<span
								class="swatch"
								:style="{ backgroundColor: item.resolved.colors.heading }"
								title="Heading"
							/>
							<span
								class="swatch"
								:style="{ backgroundColor: item.resolved.colors.accent }"
								title="Accent"
							/>
							<span
								class="swatch"
								:style="{ backgroundColor: item.resolved.colors.hover }"
								title="Hover"
							/>
						</div>
					</div>

					<ThemeOptionRow
						class="preset-card-compact"
						:label="item.entry.label"
						:colors="item.resolved.colors"
						badge="Custom"
					/>
				</UiButton>

				<DeleteButton
					:disabled="disabled"
					:aria-label="`Delete ${item.entry.label}`"
					tooltip="Delete saved theme"
					confirm-title="Delete Saved Theme"
					:confirm-message="`Delete saved theme &quot;${item.entry.label}&quot;?`"
					confirm-label="Delete"
					class="delete-saved-btn"
					@confirm="emit('deleteSaved', item.id)"
				/>
			</div>
		</div>

		<form class="save-theme-form" @submit.prevent="handleSave">
			<div class="save-theme-input">
				<UiInput
					id="new-saved-theme-name"
					v-model="newThemeName"
					placeholder="Save current theme as... (e.g. Cozy Dark)"
					:disabled="disabled"
					aria-label="Custom theme name"
				/>
			</div>
			<UiButton
				type="submit"
				variant="secondary"
				icon="save"
				:disabled="disabled || !newThemeName.trim()"
			>
				Save Current Theme
			</UiButton>
		</form>
	</section>
</template>

<style scoped>
.presets-section {
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
	text-align: left;
}

.presets-grid {
	display: grid;
	grid-template-columns: repeat(auto-fill, minmax(min(220px, 100%), 1fr));
	gap: var(--space-sm);
}

.saved-preset-wrap {
	position: relative;
	display: flex;
	min-width: 0;
}

.preset-card {
	width: 100%;
	min-width: 0;
	padding: var(--space-md);
	text-align: left;
}

.preset-card-expanded {
	display: flex;
	flex-direction: column;
	gap: var(--space-sm);
	width: 100%;
	min-width: 0;
}

.preset-card-compact {
	display: none;
}

.preset-card-top {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: var(--space-xs);
}

.saved-card-top {
	padding-right: 1.75rem;
}

.preset-label {
	font-size: 0.9rem;
	font-weight: 500;
	color: var(--text-h);
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.preset-swatches {
	display: flex;
	align-items: center;
	gap: var(--space-xs);
}

.swatch {
	width: 1.25rem;
	height: 1.25rem;
	border-radius: var(--radius-pill);
	border: 1px solid var(--border);
}

.delete-saved-btn {
	position: absolute;
	top: var(--space-xs);
	right: var(--space-xs);
}

.save-theme-form {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: var(--space-sm);
}

.save-theme-input {
	flex: 1 1 200px;
	min-width: 0;
}

@media (max-width: 640px) {
	.presets-grid {
		grid-template-columns: 1fr;
		gap: var(--space-xs);
	}

	.preset-card {
		padding: var(--space-xs) var(--space-sm);
	}

	.preset-card-expanded {
		display: none;
	}

	.preset-card-compact {
		display: flex;
	}

	.saved-preset-wrap {
		align-items: center;
		gap: var(--space-xs);
	}

	.delete-saved-btn {
		position: static;
		flex-shrink: 0;
	}
}
</style>
