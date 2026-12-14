<script setup lang="ts">
import AppIcon from '@/components/common/AppIcon.vue';
import UiBadge from '@/components/ui/UiBadge.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiHeading from '@/components/ui/UiHeading.vue';
import type { AppIconName } from '@/services/icons.js';

defineProps<{
	appName: string;
	logoSrc: string;
	logoAlt: string;
}>();

const emit = defineEmits<{
	'get-started': [];
}>();

interface WelcomeHighlight {
	icon: AppIconName;
	title: string;
	description: string;
}

const HIGHLIGHTS: WelcomeHighlight[] = [
	{
		icon: 'bullseye',
		title: 'Tailored Mock Interviews',
		description:
			'Start from curated role templates or customize questions with your target job description and resume.',
	},
	{
		icon: 'mic',
		title: 'Voice & Text Practice',
		description:
			'Respond naturally using speech-to-text and voice playback, or type your answers at your own pace.',
	},
	{
		icon: 'check',
		title: 'Structured Scorecards',
		description:
			'Review rubric-backed feedback, key strengths, and focused areas to improve—saved privately on your device.',
	},
];
</script>

<template>
	<main class="welcome-view" aria-labelledby="welcome-heading">
		<div class="welcome-backdrop" aria-hidden="true" />
		<section class="welcome-container">
			<header class="welcome-hero">
				<div class="welcome-brand">
					<img :src="logoSrc" :alt="logoAlt" class="welcome-logo" />
				</div>
				<UiBadge variant="accent">Local-First Interview Practice</UiBadge>
				<UiHeading id="welcome-heading" :level="1" align="center" class="welcome-title">
					Welcome to {{ appName }}
				</UiHeading>
				<p class="welcome-subtitle">
					Your private space to prepare for interviews with realistic mock sessions,
					AI-assisted coaching, and structured feedback—all running locally-first on
					your terms.
				</p>
			</header>

			<div class="welcome-highlights">
				<UiCard
					v-for="item in HIGHLIGHTS"
					:key="item.title"
					padding="md"
					class="highlight-card"
				>
					<div class="highlight-icon">
						<AppIcon :name="item.icon" />
					</div>
					<UiHeading :level="3" align="center">{{ item.title }}</UiHeading>
					<p class="highlight-description">{{ item.description }}</p>
				</UiCard>
			</div>

			<footer class="welcome-cta">
				<UiButton
					variant="primary"
					size="md"
					icon="play"
					class="welcome-cta-button"
					@click="emit('get-started')"
				>
					Get Started
				</UiButton>
				<p class="welcome-note">
					Choose a local WebGPU model or connect your preferred AI provider anytime in
					Settings.
				</p>
			</footer>
		</section>
	</main>
</template>

<style scoped>
.welcome-view {
	position: relative;
	min-height: 100dvh;
	display: flex;
	align-items: center;
	justify-content: center;
	padding: var(--space-xl) var(--space-md);
	background: var(--bg);
	color: var(--text);
	overflow-x: hidden;
}

.welcome-backdrop {
	position: absolute;
	inset: 0;
	pointer-events: none;
	background: radial-gradient(
		ellipse 70% 50% at 50% 15%,
		color-mix(in srgb, var(--accent) 12%, transparent),
		transparent 70%
	);
}

.welcome-container {
	position: relative;
	width: 100%;
	max-width: 820px;
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: var(--space-xl);
}

.welcome-hero {
	display: flex;
	flex-direction: column;
	align-items: center;
	text-align: center;
	gap: var(--space-md);
	max-width: 620px;
}

.welcome-brand {
	width: 7rem;
	height: 7rem;
	display: flex;
	align-items: center;
	justify-content: center;
}

.welcome-logo {
	display: block;
	width: 100%;
	height: 100%;
	object-fit: contain;
	filter: drop-shadow(0 10px 20px color-mix(in srgb, var(--text-h) 16%, transparent));
}

.welcome-title :deep(.level-1) {
	font-size: clamp(1.75rem, 3.5vw, 2.35rem);
}

.welcome-subtitle {
	margin: 0;
	font-size: 1rem;
	line-height: 1.6;
	color: var(--text);
}

.welcome-highlights {
	width: 100%;
	display: grid;
	grid-template-columns: repeat(3, minmax(0, 1fr));
	gap: var(--space-md);
}

.highlight-card {
	display: flex;
	flex-direction: column;
	align-items: center;
	text-align: center;
	gap: var(--space-sm);
}

.highlight-icon {
	width: 2.25rem;
	height: 2.25rem;
	border-radius: var(--radius-md);
	background: var(--accent-bg);
	border: 1px solid var(--accent-border);
	color: var(--accent);
	display: grid;
	place-items: center;
	font-size: 0.95rem;
}

.highlight-description {
	margin: 0;
	font-size: 0.875rem;
	line-height: 1.5;
	color: var(--text);
}

.welcome-cta {
	display: flex;
	flex-direction: column;
	align-items: center;
	gap: var(--space-sm);
	text-align: center;
}

.welcome-cta-button {
	min-width: 11rem;
}

.welcome-note {
	margin: 0;
	font-size: 0.82rem;
	color: color-mix(in srgb, var(--text) 80%, transparent);
}

@media (max-width: 720px) {
	.welcome-highlights {
		grid-template-columns: 1fr;
	}
}
</style>
