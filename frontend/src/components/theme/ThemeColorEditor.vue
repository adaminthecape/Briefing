<script setup lang="ts">
import {
	THEME_COLOR_LABELS,
	type ThemeColorKey,
	type ThemeColors,
} from '@core/config/theme.js';
import UiButton from '@/components/ui/UiButton.vue';

defineProps<{
	colors: ThemeColors;
	overrides: Partial<ThemeColors>;
	disabled: boolean;
}>();

const emit = defineEmits<{
	change: [key: ThemeColorKey, value: string];
	clear: [key: ThemeColorKey];
}>();

const tokenEntries = Object.entries(THEME_COLOR_LABELS) as [
	ThemeColorKey,
	{ label: string; description: string },
][];

function onColorInput(key: ThemeColorKey, event: Event): void {
	const target = event.target as HTMLInputElement | null;
	if (target?.value) {
		emit('change', key, target.value);
	}
}
</script>

<template>
	<section class="flex flex-col gap-3 text-left" aria-labelledby="theme-colors-heading">
		<div>
			<h2 id="theme-colors-heading" class="m-0 text-base font-semibold text-heading">
				Individual Colours
			</h2>
			<p class="mt-0.5 text-sm text-text">
				Fine-tune any colour token on top of the selected preset.
			</p>
		</div>

		<div class="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
			<div
				v-for="[key, meta] in tokenEntries"
				:key="key"
				class="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-bg p-3"
			>
				<div class="min-w-0 flex-1">
					<div class="flex items-center gap-2">
						<span class="text-sm font-medium text-heading">{{ meta.label }}</span>
						<span
							v-if="overrides[key]"
							class="rounded-pill border border-accent-border bg-accent-bg px-1.5 py-0.5 text-[10px] font-medium text-heading"
						>
							Custom
						</span>
					</div>
					<p class="mt-0.5 truncate text-xs text-text">{{ meta.description }}</p>
				</div>

				<div class="flex items-center gap-2 shrink-0">
					<code class="rounded bg-surface px-2 py-0.5 text-xs text-heading">
						{{ colors[key] }}
					</code>
					<input
						type="color"
						:value="colors[key]"
						:disabled="disabled"
						:aria-label="`Pick ${meta.label} colour`"
						class="h-8 w-8 cursor-pointer rounded border border-border bg-transparent p-0.5 disabled:cursor-default disabled:opacity-50"
						@input="onColorInput(key, $event)"
					/>
					<UiButton
						v-if="overrides[key]"
						variant="secondary"
						size="xs"
						icon="reset"
						:disabled="disabled"
						:tooltip="`Reset ${meta.label} to preset default`"
						:aria-label="`Reset ${meta.label}`"
						class="h-8 w-8"
						@click="emit('clear', key)"
					/>
				</div>
			</div>
		</div>
	</section>
</template>
