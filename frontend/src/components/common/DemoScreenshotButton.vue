<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import UiButton from '@/components/ui/UiButton.vue';
import {
	buildScreenshotFilename,
	captureAndSaveScreenshot,
	getSavedDirectoryHandle,
	pickScreenshotDirectory,
	supportsDirectoryPicker,
} from '@/services/screenshot.js';

const props = defineProps<{
	locationName: string;
}>();

const busy = ref(false);
const savedDirectoryName = ref<string | null>(null);
const statusText = ref<string | null>(null);
const statusError = ref(false);
let statusTimer: ReturnType<typeof setTimeout> | null = null;

const canPickDirectory = computed(() => supportsDirectoryPicker());

const captureTooltip = computed(() => {
	if (savedDirectoryName.value) {
		return `Save screenshot (${props.locationName}) to "${savedDirectoryName.value}"`;
	}
	return canPickDirectory.value
		? `Save screenshot (${props.locationName}) — choose folder once`
		: `Download screenshot (${props.locationName})`;
});

const folderTooltip = computed(() =>
	savedDirectoryName.value
		? `Screenshot folder: ${savedDirectoryName.value} (click to change)`
		: 'Choose screenshot folder',
);

function showStatus(message: string, isError = false): void {
	if (statusTimer !== null) {
		clearTimeout(statusTimer);
	}
	statusText.value = message;
	statusError.value = isError;
	statusTimer = setTimeout(() => {
		statusText.value = null;
		statusError.value = false;
	}, 2600);
}

onMounted(async () => {
	if (!canPickDirectory.value) {
		return;
	}
	const handle = await getSavedDirectoryHandle();
	if (handle) {
		savedDirectoryName.value = handle.name;
	}
});

async function handleCapture(): Promise<void> {
	if (busy.value) {
		return;
	}
	busy.value = true;
	try {
		const filename = buildScreenshotFilename(props.locationName);
		const result = await captureAndSaveScreenshot(filename);
		if (result.status === 'cancelled') {
			return;
		}
		if (result.mode === 'directory') {
			savedDirectoryName.value = result.directoryName;
			showStatus(`Saved ${result.filename}`);
		} else {
			showStatus(`Downloaded ${result.filename}`);
		}
	} catch (err) {
		showStatus(err instanceof Error ? err.message : 'Screenshot failed', true);
	} finally {
		busy.value = false;
	}
}

async function handleChooseFolder(): Promise<void> {
	if (busy.value || !canPickDirectory.value) {
		return;
	}
	try {
		const handle = await pickScreenshotDirectory();
		if (handle) {
			savedDirectoryName.value = handle.name;
			showStatus(`Folder: ${handle.name}`);
		}
	} catch (err) {
		showStatus(err instanceof Error ? err.message : 'Could not select folder', true);
	}
}
</script>

<template>
	<div class="demo-screenshot-dock" data-screenshot-ignore="true">
		<UiButton
			size="xs"
			variant="ghost"
			icon="camera"
			:loading="busy"
			:aria-label="captureTooltip"
			tooltip-position="bottom"
			@click="handleCapture"
		/>
		<UiButton
			v-if="canPickDirectory"
			size="xs"
			variant="ghost"
			icon="folder-open"
			:disabled="busy"
			:aria-label="folderTooltip"
			tooltip-position="bottom"
			@click="handleChooseFolder"
		/>
		<span
			v-if="statusText"
			class="demo-screenshot-status"
			:class="{ 'is-error': statusError }"
		>
			{{ statusText }}
		</span>
	</div>
</template>

<style scoped>
.demo-screenshot-dock {
	position: fixed;
	top: var(--space-sm);
	left: 50%;
	transform: translateX(-50%);
	z-index: 60;
	display: inline-flex;
	align-items: center;
	gap: var(--space-xs);
	padding: 2px var(--space-xs);
	background: color-mix(in srgb, var(--code-bg) 88%, transparent);
	backdrop-filter: blur(8px);
	border: 1px solid var(--border);
	border-radius: var(--radius-pill);
	box-shadow: 0 2px 10px color-mix(in srgb, var(--text) 10%, transparent);
}

.demo-screenshot-status {
	font-size: 0.75rem;
	color: var(--accent);
	padding-right: var(--space-xs);
	max-width: 240px;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.demo-screenshot-status.is-error {
	color: var(--danger, #e11d48);
}
</style>
