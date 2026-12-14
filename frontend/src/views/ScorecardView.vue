<script setup lang="ts">
import { computed } from 'vue';
import {
	exportSessionMarkdown,
	startInterview,
	useInterviewState,
} from '@/state/interviewState.js';
import { navigateTo } from '@/state/navigationState.js';
import UiBadge from '@/components/ui/UiBadge.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiHeading from '@/components/ui/UiHeading.vue';
import UiPageHeader from '@/components/ui/UiPageHeader.vue';
import UiProgressBar from '@/components/ui/UiProgressBar.vue';

const { state } = useInterviewState();

const session = computed(() => state.activeSession);
const scorecard = computed(() => session.value?.scorecard ?? null);

async function handlePracticeAgain(): Promise<void> {
	if (!session.value) return;
	await startInterview({
		templateId: session.value.templateId,
		role: session.value.role,
		seniority: session.value.seniority,
		targetQuestions: session.value.targetQuestions,
		jobDescription: session.value.jobDescription,
		resumeContext: session.value.resumeContext,
	});
}
</script>

<template>
	<main class="scorecard-view">
		<UiPageHeader
			:title="session ? `Scorecard: ${session.templateName}` : 'Interview Scorecard'"
			:subtitle="session ? `${session.role} (${session.seniority})` : undefined"
			show-back
			@back="navigateTo('home')"
		>
			<template v-if="session" #actions>
				<UiButton
					variant="secondary"
					size="sm"
					icon="save"
					@click="exportSessionMarkdown(session.id)"
				>
					Export Markdown
				</UiButton>
				<UiButton
					variant="primary"
					size="sm"
					icon="play"
					:loading="state.submitting"
					@click="void handlePracticeAgain()"
				>
					Practice Again
				</UiButton>
			</template>
		</UiPageHeader>

		<UiCard v-if="!session || !scorecard" padding="lg">
			<p class="copy">No completed scorecard selected yet.</p>
			<UiButton variant="primary" size="sm" @click="navigateTo('home')">
				Back to Home
			</UiButton>
		</UiCard>

		<template v-else>
			<UiCard padding="lg" class="hero-score">
				<div class="hero-top">
					<div>
						<UiHeading :level="2">Overall Performance</UiHeading>
						<p class="copy">{{ scorecard.summary }}</p>
					</div>
					<div class="score-pill">
						<span class="score-num">{{ scorecard.overallScore }}</span>
						<span class="score-denom">/100</span>
					</div>
				</div>
				<UiProgressBar :value="scorecard.overallScore" label="Overall interview score" />
			</UiCard>

			<div v-if="scorecard.rubricScores.length > 0" class="rubric-grid">
				<UiCard
					v-for="item in scorecard.rubricScores"
					:key="item.dimensionId"
					padding="md"
					class="rubric-card"
				>
					<div class="rubric-head">
						<UiHeading :level="4">{{ item.dimensionName }}</UiHeading>
						<UiBadge variant="accent">{{ item.score }}/5</UiBadge>
					</div>
					<UiProgressBar :value="(item.score / 5) * 100" :label="item.dimensionName" />
					<p class="copy">{{ item.summary }}</p>
				</UiCard>
			</div>

			<div class="summary-grid">
				<UiCard padding="md">
					<UiHeading :level="3">Top Strengths</UiHeading>
					<ul class="bullet-list">
						<li v-for="(s, idx) in scorecard.topStrengths" :key="idx">{{ s }}</li>
					</ul>
				</UiCard>
				<UiCard padding="md">
					<UiHeading :level="3">Areas to Improve</UiHeading>
					<ul class="bullet-list">
						<li v-for="(imp, idx) in scorecard.topImprovements" :key="idx">{{ imp }}</li>
					</ul>
				</UiCard>
			</div>

			<section v-if="session.questionFeedback.length > 0" class="questions-section">
				<UiHeading :level="2">Question-by-Question Breakdown</UiHeading>
				<UiCard
					v-for="qf in session.questionFeedback"
					:key="qf.questionIndex"
					padding="md"
					class="qf-card"
				>
					<div class="rubric-head">
						<UiHeading :level="4">Q{{ qf.questionIndex + 1 }}: {{ qf.question }}</UiHeading>
						<UiBadge variant="accent">{{ qf.score }}/5</UiBadge>
					</div>
					<div v-if="qf.strengths.length > 0" class="qf-block">
						<strong>Strengths:</strong>
						<ul class="bullet-list">
							<li v-for="(s, i) in qf.strengths" :key="i">{{ s }}</li>
						</ul>
					</div>
					<div v-if="qf.gaps.length > 0" class="qf-block">
						<strong>Gaps:</strong>
						<ul class="bullet-list">
							<li v-for="(g, i) in qf.gaps" :key="i">{{ g }}</li>
						</ul>
					</div>
					<p v-if="qf.suggestedFraming" class="suggested">
						<strong>Suggested Framing:</strong> {{ qf.suggestedFraming }}
					</p>
				</UiCard>
			</section>
		</template>
	</main>
</template>

<style scoped>
.scorecard-view {
	display: flex;
	flex-direction: column;
	gap: var(--space-lg);
	padding: 0 var(--space-lg) var(--space-lg);
	max-width: 980px;
	width: 100%;
	margin: 0 auto;
}

.hero-score {
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
}

.hero-top {
	display: flex;
	align-items: flex-start;
	justify-content: space-between;
	gap: var(--space-md);
}

.score-pill {
	display: flex;
	align-items: baseline;
	gap: 0.15rem;
	padding: var(--space-sm) var(--space-md);
	border-radius: var(--radius-md);
	background: var(--accent-bg);
	border: 1px solid var(--accent-border);
	color: var(--text-h);
}

.score-num {
	font-size: 1.75rem;
	font-weight: 700;
}

.score-denom {
	font-size: 0.9rem;
	opacity: 0.75;
}

.rubric-grid,
.summary-grid {
	display: grid;
	grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
	gap: var(--space-md);
}

.rubric-card,
.qf-card {
	display: flex;
	flex-direction: column;
	gap: var(--space-sm);
}

.rubric-head {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: var(--space-sm);
}

.questions-section {
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
}

.copy {
	margin: 0;
	color: var(--text);
	line-height: 1.5;
}

.bullet-list {
	margin: var(--space-xs) 0 0;
	padding-left: 1.25rem;
	color: var(--text);
	display: flex;
	flex-direction: column;
	gap: 0.25rem;
}

.qf-block {
	font-size: 0.92rem;
	color: var(--text);
}

.suggested {
	margin: 0;
	padding: var(--space-sm);
	border-radius: var(--radius-sm);
	background: var(--code-bg);
	color: var(--text);
	font-size: 0.9rem;
	line-height: 1.45;
}
</style>
