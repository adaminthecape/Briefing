<script setup lang="ts">
withDefaults(
	defineProps<{
		showBanners?: boolean;
	}>(),
	{
		showBanners: true,
	},
);
</script>

<template>
	<div class="ui-app-shell">
		<slot name="sidebar" />

		<div class="ui-app-main">
			<div class="ui-app-main-content">
				<div v-if="showBanners && $slots.banners" class="ui-app-banners">
					<slot name="banners" />
				</div>
				<slot />
			</div>

			<slot name="bottom-bar" />
		</div>

		<slot name="overlays" />
	</div>
</template>

<style scoped>
.ui-app-shell {
	display: flex;
	flex-direction: row;
	height: 100svh;
	width: 100%;
	overflow: hidden;
	background:
		radial-gradient(
			900px 520px at 12% -10%,
			color-mix(in srgb, var(--accent) 7%, transparent),
			transparent 65%
		),
		radial-gradient(
			760px 460px at 90% 105%,
			color-mix(in srgb, var(--accent) 5%, transparent),
			transparent 65%
		),
		var(--bg);
}

.ui-app-main {
	flex: 1;
	min-width: 0;
	min-height: 0;
	display: flex;
	flex-direction: column;
}

.ui-app-main-content {
	flex: 1;
	min-width: 0;
	min-height: 0;
	display: flex;
	flex-direction: column;
	overflow-y: auto;
}

.ui-app-banners {
	display: flex;
	flex-direction: column;
	gap: var(--space-sm);
	max-width: 960px;
	width: 100%;
	margin: 0 auto;
	padding: var(--space-md) var(--space-md) 0;
	box-sizing: border-box;
}
</style>
