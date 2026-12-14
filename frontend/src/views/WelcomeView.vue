<script setup lang="ts">
import AppIcon from '@/components/common/AppIcon.vue';
import ThemeDropdown from '@/components/theme/ThemeDropdown.vue';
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
	'hide-once': [];
	'hide-forever': [];
}>();

interface WelcomeHighlight {
	icon: AppIconName;
	title: string;
	description: string;
}

const HIGHLIGHTS: WelcomeHighlight[] = [
	{
		icon: 'file',
		title: 'Instant Article Briefings',
		description:
			'Extract clean text from any URL or pasted article to generate a structured summary, key takeaways, and spoken script.',
	},
	{
		icon: 'volume-high',
		title: 'Neural Audio Playback',
		description:
			'Listen to briefings or full articles section by section with private in-browser TTS, speed controls, and voice selection.',
	},
	{
		icon: 'chat',
		title: 'Grounded Pause & Ask Q&A',
		description:
			'Pause playback anytime to ask questions answered strictly from the source text—using local WebGPU models or your own API key.',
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
				<UiBadge variant="accent">Local-First Audio Briefing</UiBadge>
				<UiHeading id="welcome-heading" :level="1" align="center" class="welcome-title">
					Welcome to {{ appName }}
				</UiHeading>
				<p class="welcome-subtitle">
					Turn any article URL or pasted text into a crisp spoken briefing,
					section-by-section audio reader, and grounded Q&amp;A session—right in your
					browser.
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
			<p class="welcome-note">
				Includes sample articles ready to play immediately. Choose a local WebGPU model
				or connect your preferred AI provider anytime in Settings.
			</p>

			<footer class="welcome-cta">
				<div class="welcome-cta-actions">
					<UiButton
						variant="primary"
						size="md"
						icon="play"
						class="welcome-cta-button"
						@click="emit('hide-once')"
					>
						Get Started
					</UiButton>
					<UiButton
						variant="ghost"
						size="md"
						class="welcome-cta-button"
						@click="emit('hide-forever')"
					>
						Don't Show Again
					</UiButton>
				</div>
			</footer>

			<div class="welcome-theme-bar">
				<span class="welcome-theme-label">
					<AppIcon name="palette" class="welcome-theme-icon" aria-hidden="true" />
					<span>Theme</span>
				</span>
				<ThemeDropdown aria-label="Choose appearance theme" align="right" />
			</div>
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

.welcome-cta-actions {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: center;
	gap: var(--space-sm);
}

.welcome-cta-button {
	min-width: 11rem;
}

.welcome-note {
	margin: 0;
	font-size: 0.82rem;
	color: color-mix(in srgb, var(--text) 80%, transparent);
}

.welcome-theme-bar {
	display: inline-flex;
	flex-wrap: wrap;
	align-items: center;
	justify-content: center;
	gap: var(--space-sm) var(--space-md);
	padding: var(--space-sm) var(--space-md);
	border-radius: var(--radius-lg);
	border: 1px solid var(--border);
	background: var(--code-bg);
}

.welcome-theme-label {
	display: inline-flex;
	align-items: center;
	gap: var(--space-xs);
	font-size: 0.875rem;
	font-weight: 600;
	color: var(--text-h);
}

.welcome-theme-icon {
	color: var(--accent);
	font-size: 0.9rem;
}

@media (max-width: 767px) {
	.welcome-view {
		padding-bottom: calc(5.5rem + env(safe-area-inset-bottom, 0px));
	}

	.welcome-cta {
		position: fixed;
		inset-inline: 0;
		bottom: 0;
		z-index: 40;
		padding: var(--space-sm) var(--space-md) calc(var(--space-sm) + env(safe-area-inset-bottom, 0px));
		background: color-mix(in srgb, var(--bg) 92%, transparent);
		backdrop-filter: blur(10px);
		border-top: 1px solid var(--border);
		box-shadow: var(--shadow);
	}

	.welcome-cta-actions {
		width: 100%;
		max-width: 480px;
	}

	.welcome-cta-button {
		flex: 1 1 0;
		min-width: 0;
	}
}

@media (max-width: 720px) {
	.welcome-highlights {
		grid-template-columns: 1fr;
	}
}
</style>
