<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import {
	estimateTokenCount,
	MAX_JOB_DESCRIPTION_TOKENS,
	MAX_RESUME_TOKENS,
	type SavedDocument,
	type SavedDocumentKind,
} from '@core/interview/index.js';
import {
	clearInterviewError,
	deleteLibraryDocument,
	loadInterviewData,
	saveLibraryDocument,
	suggestLibraryDocumentTitle,
	summarizeJobDescription,
	summarizeResumeContext,
	useInterviewState,
} from '@/state/interviewState.js';
import DeleteButton from '@/components/common/DeleteButton.vue';
import UiBadge from '@/components/ui/UiBadge.vue';
import UiBanner from '@/components/ui/UiBanner.vue';
import UiButton from '@/components/ui/UiButton.vue';
import UiCard from '@/components/ui/UiCard.vue';
import UiHeading from '@/components/ui/UiHeading.vue';
import UiInput from '@/components/ui/UiInput.vue';
import UiModal from '@/components/ui/UiModal.vue';
import UiPageHeader from '@/components/ui/UiPageHeader.vue';
import UiTabs, { type UiTabItem } from '@/components/ui/UiTabs.vue';
import UiTextarea from '@/components/ui/UiTextarea.vue';
import UiTextTrimModal from '@/components/ui/UiTextTrimModal.vue';

const props = defineProps<{
	selectedModel: string;
}>();

const { state } = useInterviewState();

const activeTab = ref<SavedDocumentKind>('cv');
const editorOpen = ref(false);
const editingDocId = ref<string | null>(null);
const draftTitle = ref('');
const draftContent = ref('');
const saving = ref(false);
const generatingTitle = ref(false);

const trimModalOpen = ref(false);
const trimLoading = ref(false);
const trimError = ref<string | null>(null);
const trimSummary = ref('');
const trimOriginalTokens = ref(0);
let pastePending = false;

const hasModelConfigured = computed(() => Boolean(props.selectedModel?.trim()));

const cvDocs = computed(() => state.documents.filter((d) => d.kind === 'cv'));
const jdDocs = computed(() => state.documents.filter((d) => d.kind === 'jd'));
const visibleDocs = computed(() => (activeTab.value === 'cv' ? cvDocs.value : jdDocs.value));

const tabItems = computed<UiTabItem[]>(() => [
	{ id: 'cv', label: 'CVs / Resumes', icon: 'file', badge: cvDocs.value.length },
	{ id: 'jd', label: 'Job Descriptions', icon: 'file', badge: jdDocs.value.length },
]);

const activeKindMeta = computed(() =>
	activeTab.value === 'cv'
		? {
				singular: 'CV / Resume',
				titlePlaceholder: 'e.g. Senior Frontend CV (auto-generated if blank)',
				contentPlaceholder: 'Paste your CV, resume, or project highlights...',
				maxTokens: MAX_RESUME_TOKENS,
				itemLabel: 'resume / CV',
				trimTitle: 'Summarize CV / Resume',
				summarize: summarizeResumeContext,
			}
		: {
				singular: 'Job Description',
				titlePlaceholder: 'e.g. Staff Platform Engineer @ Acme (auto-generated if blank)',
				contentPlaceholder: 'Paste the job description to save for future interviews...',
				maxTokens: MAX_JOB_DESCRIPTION_TOKENS,
				itemLabel: 'job description',
				trimTitle: 'Summarize Job Description',
				summarize: summarizeJobDescription,
			},
);

function openCreateModal(): void {
	editingDocId.value = null;
	draftTitle.value = '';
	draftContent.value = '';
	generatingTitle.value = false;
	trimModalOpen.value = false;
	trimLoading.value = false;
	trimError.value = null;
	trimSummary.value = '';
	trimOriginalTokens.value = 0;
	pastePending = false;
	editorOpen.value = true;
}

function openEditModal(doc: SavedDocument): void {
	editingDocId.value = doc.id;
	draftTitle.value = doc.title;
	draftContent.value = doc.content;
	generatingTitle.value = false;
	trimModalOpen.value = false;
	trimLoading.value = false;
	trimError.value = null;
	trimSummary.value = '';
	trimOriginalTokens.value = 0;
	pastePending = false;
	editorOpen.value = true;
}

async function startTrimModal(originalTokens?: number): Promise<void> {
	trimOriginalTokens.value = originalTokens ?? estimateTokenCount(draftContent.value);
	trimSummary.value = '';
	trimError.value = null;
	trimLoading.value = true;
	trimModalOpen.value = true;
	try {
		const summary = await activeKindMeta.value.summarize(draftContent.value, (delta) => {
			trimSummary.value += delta;
		});
		trimSummary.value = summary;
	} catch (err) {
		trimError.value = err instanceof Error ? err.message : String(err);
	} finally {
		trimLoading.value = false;
	}
}

function handleContentPaste(): void {
	pastePending = true;
	window.setTimeout(() => {
		pastePending = false;
	}, 100);
}

function handleContentInput(value: string): void {
	draftContent.value = value;
	if (!pastePending) return;
	pastePending = false;
	if (!hasModelConfigured.value || trimLoading.value) return;
	const tokens = estimateTokenCount(value);
	if (tokens > activeKindMeta.value.maxTokens) {
		void startTrimModal(tokens);
	}
}

function handleConfirmSummary(): void {
	const trimmed = trimSummary.value.trim();
	if (trimmed) {
		draftContent.value = trimmed;
	}
	trimModalOpen.value = false;
}

function handleKeepOriginal(): void {
	trimModalOpen.value = false;
}

async function handleSaveDocument(): Promise<void> {
	if (!draftContent.value.trim()) return;
	saving.value = true;
	try {
		const saved = await saveLibraryDocument({
			id: editingDocId.value ?? undefined,
			kind: activeTab.value,
			title: draftTitle.value,
			content: draftContent.value,
		});
		if (saved) {
			editorOpen.value = false;
		}
	} finally {
		saving.value = false;
	}
}

async function handleGenerateTitle(): Promise<void> {
	if (!draftContent.value.trim() || generatingTitle.value) return;
	generatingTitle.value = true;
	try {
		const suggested = await suggestLibraryDocumentTitle(activeTab.value, draftContent.value);
		if (suggested) {
			draftTitle.value = suggested;
		}
	} finally {
		generatingTitle.value = false;
	}
}

function formatDate(iso: string): string {
	const d = new Date(iso);
	return Number.isNaN(d.getTime()) ? iso.slice(0, 10) : d.toLocaleDateString();
}

function previewText(content: string): string {
	const singleLine = content.replace(/\s+/g, ' ').trim();
	return singleLine.length > 180 ? `${singleLine.slice(0, 177)}...` : singleLine;
}

onMounted(() => {
	if (state.documents.length === 0) {
		void loadInterviewData();
	}
});
</script>

<template>
	<main class="library-view">
		<UiPageHeader
			title="Library"
			subtitle="Save and manage CVs and job descriptions to reuse across mock interviews."
		>
			<template #actions>
				<UiButton variant="primary" size="sm" icon="plus" @click="openCreateModal">
					Add {{ activeKindMeta.singular }}
				</UiButton>
			</template>
		</UiPageHeader>

		<UiBanner
			v-if="state.error"
			variant="error"
			:message="state.error"
			dismissible
			@dismiss="clearInterviewError"
		/>

		<UiTabs
			:items="tabItems"
			:model-value="activeTab"
			aria-label="Library document types"
			@update:model-value="activeTab = $event as SavedDocumentKind"
		/>

		<UiCard v-if="visibleDocs.length === 0" padding="lg">
			<div class="empty-state">
				<p class="empty-copy">
					No saved {{ activeTab === 'cv' ? 'CVs or resumes' : 'job descriptions' }} yet.
					Paste one to summarize and save it for quick reuse.
				</p>
				<UiButton variant="primary" size="sm" icon="plus" @click="openCreateModal">
					Add {{ activeKindMeta.singular }}
				</UiButton>
			</div>
		</UiCard>

		<div v-else class="doc-list">
			<UiCard v-for="doc in visibleDocs" :key="`${doc.kind}:${doc.id}`" padding="md">
				<div class="doc-row">
					<div class="doc-info">
						<div class="doc-title-line">
							<UiHeading :level="3">{{ doc.title }}</UiHeading>
							<UiBadge variant="default">
								~{{ estimateTokenCount(doc.content) }} tokens
							</UiBadge>
						</div>
						<p class="doc-preview">{{ previewText(doc.content) }}</p>
						<p class="doc-meta">Updated {{ formatDate(doc.updatedAt) }}</p>
					</div>
					<div class="doc-actions">
						<UiButton
							variant="secondary"
							size="sm"
							icon="edit"
							@click="openEditModal(doc)"
						>
							Edit
						</UiButton>
						<DeleteButton
							label="Delete"
							confirm-title="Delete Saved Document"
							:confirm-message="`Delete &quot;${doc.title}&quot; from your library?`"
							@confirm="void deleteLibraryDocument(doc.kind, doc.id)"
						/>
					</div>
				</div>
			</UiCard>
		</div>

		<UiModal
			:open="editorOpen"
			:title="
				editingDocId
					? `Edit ${activeKindMeta.singular}`
					: `Save ${activeKindMeta.singular}`
			"
			max-width="580px"
			:loading="saving"
			@close="editorOpen = false"
		>
			<div class="modal-form">
				<div class="title-row">
					<UiInput
						v-model="draftTitle"
						class="title-input"
						label="Title (Optional)"
						:placeholder="activeKindMeta.titlePlaceholder"
						:disabled="saving || generatingTitle"
					/>
					<UiButton
						variant="secondary"
						size="md"
						icon="generate"
						:disabled="!draftContent.trim() || saving || generatingTitle"
						:loading="generatingTitle"
						@click="void handleGenerateTitle()"
					>
						Auto-title
					</UiButton>
				</div>
				<UiTextarea
					:model-value="draftContent"
					:label="activeKindMeta.singular"
					:placeholder="activeKindMeta.contentPlaceholder"
					:rows="8"
					:disabled="saving"
					@update:model-value="handleContentInput"
					@paste="handleContentPaste"
				/>
			</div>

			<template #footer>
				<UiButton variant="ghost" :disabled="saving" @click="editorOpen = false">
					Cancel
				</UiButton>
				<UiButton
					variant="primary"
					icon="save"
					:disabled="!draftContent.trim() || saving"
					:loading="saving"
					@click="void handleSaveDocument()"
				>
					{{ editingDocId ? 'Save Changes' : 'Save to Library' }}
				</UiButton>
			</template>
		</UiModal>

		<UiTextTrimModal
			:open="trimModalOpen"
			:title="activeKindMeta.trimTitle"
			:item-label="activeKindMeta.itemLabel"
			:loading="trimLoading"
			:error="trimError"
			:original-tokens="trimOriginalTokens"
			:max-tokens="activeKindMeta.maxTokens"
			:summary="trimSummary"
			@update:summary="trimSummary = $event"
			@confirm="handleConfirmSummary"
			@keep-original="handleKeepOriginal"
			@retry="void startTrimModal()"
		/>
	</main>
</template>

<style scoped>
.library-view {
	display: flex;
	flex-direction: column;
	gap: var(--space-lg);
	padding: 0 var(--space-lg) var(--space-lg);
	max-width: 1040px;
	width: 100%;
	margin: 0 auto;
}

.empty-state {
	display: flex;
	flex-direction: column;
	align-items: flex-start;
	gap: var(--space-md);
}

.empty-copy {
	margin: 0;
	color: var(--text);
	line-height: 1.5;
}

.doc-list {
	display: flex;
	flex-direction: column;
	gap: var(--space-sm);
}

.doc-row {
	display: flex;
	flex-wrap: wrap;
	align-items: flex-start;
	justify-content: space-between;
	gap: var(--space-md);
}

.doc-info {
	display: flex;
	flex-direction: column;
	gap: var(--space-xs);
	flex: 1;
	min-width: 240px;
}

.doc-title-line {
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: var(--space-sm);
}

.doc-preview {
	margin: 0;
	color: var(--text);
	font-size: 0.9rem;
	line-height: 1.45;
}

.doc-meta {
	margin: 0;
	color: var(--text);
	opacity: 0.75;
	font-size: 0.8rem;
}

.doc-actions {
	display: flex;
	align-items: center;
	gap: var(--space-xs);
}

.modal-form {
	display: flex;
	flex-direction: column;
	gap: var(--space-md);
}

.title-row {
	display: flex;
	align-items: flex-end;
	gap: var(--space-sm);
}

.title-input {
	flex: 1;
}
</style>
