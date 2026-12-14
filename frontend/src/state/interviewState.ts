import { reactive, readonly } from 'vue';
import {
	formatSessionMarkdown,
	InterviewService,
	type InterviewSession,
	type InterviewTemplate,
	type SavedDocument,
	type SavedDocumentKind,
	type StartInterviewOptions,
} from '@core/interview/index.js';
import { downloadTextFile } from '@/services/fileTransfer.js';
import { getAppService } from '@/services/tauriApp.js';
import { speakText, stopSpeaking } from '@/services/tts.js';
import { navigateTo } from '@/state/navigationState.js';

interface InterviewState {
	templates: InterviewTemplate[];
	sessions: InterviewSession[];
	documents: SavedDocument[];
	activeSession: InterviewSession | null;
	loading: boolean;
	submitting: boolean;
	streamingReply: string;
	error: string | null;
	autoSpeak: boolean;
}

const state = reactive<InterviewState>({
	templates: [],
	sessions: [],
	documents: [],
	activeSession: null,
	loading: false,
	submitting: false,
	streamingReply: '',
	error: null,
	autoSpeak: true,
});

async function getInterviewService(): Promise<InterviewService> {
	const appService = await getAppService();
	return new InterviewService(appService);
}

function speakLatestInterviewerTurn(session: InterviewSession): void {
	if (!state.autoSpeak) return;
	const lastTurn = session.turns[session.turns.length - 1];
	if (lastTurn?.role === 'interviewer' && lastTurn.content.trim()) {
		void speakText(lastTurn.content);
	}
}

function upsertSessionInList(session: InterviewSession): void {
	const idx = state.sessions.findIndex((s) => s.id === session.id);
	if (idx >= 0) {
		state.sessions[idx] = session;
	} else {
		state.sessions.unshift(session);
	}
	state.sessions.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function loadInterviewData(): Promise<void> {
	state.loading = true;
	state.error = null;
	try {
		const service = await getInterviewService();
		const [templates, sessions, documents] = await Promise.all([
			service.listTemplates(),
			service.listSessions(),
			service.listDocuments(),
		]);
		state.templates = templates;
		state.sessions = sessions;
		state.documents = documents;
	} catch (err) {
		state.error = err instanceof Error ? err.message : String(err);
	} finally {
		state.loading = false;
	}
}

export async function startInterview(
	options: Omit<StartInterviewOptions, 'onContentDelta'>,
): Promise<boolean> {
	stopSpeaking();
	state.submitting = true;
	state.streamingReply = '';
	state.error = null;
	try {
		const service = await getInterviewService();
		const session = await service.startSession({
			...options,
			onContentDelta: (delta) => {
				state.streamingReply += delta;
			},
		});
		state.activeSession = session;
		upsertSessionInList(session);
		state.streamingReply = '';
		navigateTo('interview');
		speakLatestInterviewerTurn(session);
		return true;
	} catch (err) {
		state.error = err instanceof Error ? err.message : String(err);
		state.streamingReply = '';
		return false;
	} finally {
		state.submitting = false;
	}
}

export async function openSession(sessionId: string): Promise<void> {
	stopSpeaking();
	state.loading = true;
	state.error = null;
	try {
		const service = await getInterviewService();
		const session = await service.getSession(sessionId);
		if (!session) {
			state.error = 'Interview session not found.';
			return;
		}
		state.activeSession = session;
		navigateTo(session.status === 'completed' ? 'scorecard' : 'interview');
	} catch (err) {
		state.error = err instanceof Error ? err.message : String(err);
	} finally {
		state.loading = false;
	}
}

export async function submitAnswer(answerText: string): Promise<boolean> {
	if (!state.activeSession) return false;
	const trimmed = answerText.trim();
	if (!trimmed) return false;
	stopSpeaking();
	state.submitting = true;
	state.streamingReply = '';
	state.error = null;

	// Immediately reflect the user's answer in the chat history before awaiting the model.
	state.activeSession = {
		...state.activeSession,
		turns: [
			...state.activeSession.turns,
			{
				id: `pending_${Date.now()}`,
				role: 'candidate',
				content: trimmed,
				timestamp: new Date().toISOString(),
				stage: state.activeSession.currentStage,
				questionIndex: state.activeSession.currentQuestionIndex,
			},
		],
	};

	try {
		const service = await getInterviewService();
		const updated = await service.submitAnswer(state.activeSession.id, trimmed, {
			onContentDelta: (delta) => {
				state.streamingReply += delta;
			},
		});
		state.activeSession = updated;
		upsertSessionInList(updated);
		state.streamingReply = '';
		if (updated.status === 'completed' && updated.scorecard) {
			navigateTo('scorecard');
		} else {
			speakLatestInterviewerTurn(updated);
		}
		return true;
	} catch (err) {
		state.error = err instanceof Error ? err.message : String(err);
		state.streamingReply = '';
		return false;
	} finally {
		state.submitting = false;
	}
}

export async function retryLastMessage(): Promise<boolean> {
	if (!state.activeSession || state.submitting) return false;
	const turns = state.activeSession.turns;
	let lastCandidateIdx = -1;
	for (let i = turns.length - 1; i >= 0; i--) {
		if (turns[i].role === 'candidate') {
			lastCandidateIdx = i;
			break;
		}
	}
	if (lastCandidateIdx === -1) return false;

	stopSpeaking();
	state.submitting = true;
	state.streamingReply = '';
	state.error = null;
	state.activeSession = {
		...state.activeSession,
		turns: turns.slice(0, lastCandidateIdx + 1),
	};

	try {
		const service = await getInterviewService();
		const updated = await service.retryLastTurn(state.activeSession.id, {
			onContentDelta: (delta) => {
				state.streamingReply += delta;
			},
		});
		state.activeSession = updated;
		upsertSessionInList(updated);
		state.streamingReply = '';
		if (updated.status === 'completed' && updated.scorecard) {
			navigateTo('scorecard');
		} else {
			speakLatestInterviewerTurn(updated);
		}
		return true;
	} catch (err) {
		state.error = err instanceof Error ? err.message : String(err);
		state.streamingReply = '';
		return false;
	} finally {
		state.submitting = false;
	}
}

export async function skipToNextQuestion(): Promise<boolean> {
	if (!state.activeSession || state.submitting) return false;
	stopSpeaking();
	state.submitting = true;
	state.streamingReply = '';
	state.error = null;
	try {
		const service = await getInterviewService();
		const updated = await service.skipQuestion(state.activeSession.id, {
			onContentDelta: (delta) => {
				state.streamingReply += delta;
			},
		});
		state.activeSession = updated;
		upsertSessionInList(updated);
		state.streamingReply = '';
		speakLatestInterviewerTurn(updated);
		return true;
	} catch (err) {
		state.error = err instanceof Error ? err.message : String(err);
		state.streamingReply = '';
		return false;
	} finally {
		state.submitting = false;
	}
}

export async function requestHint(): Promise<void> {
	if (!state.activeSession) return;
	state.submitting = true;
	state.error = null;
	try {
		const service = await getInterviewService();
		const updated = await service.requestHint(state.activeSession.id);
		state.activeSession = updated;
		upsertSessionInList(updated);
	} catch (err) {
		state.error = err instanceof Error ? err.message : String(err);
	} finally {
		state.submitting = false;
	}
}

export async function finishInterview(): Promise<void> {
	if (!state.activeSession) return;
	stopSpeaking();
	state.submitting = true;
	state.streamingReply = '';
	state.error = null;
	try {
		const service = await getInterviewService();
		const completed = await service.finishSession(state.activeSession.id, {
			onContentDelta: (delta) => {
				state.streamingReply += delta;
			},
		});
		state.activeSession = completed;
		upsertSessionInList(completed);
		state.streamingReply = '';
		navigateTo('scorecard');
	} catch (err) {
		state.error = err instanceof Error ? err.message : String(err);
		state.streamingReply = '';
	} finally {
		state.submitting = false;
	}
}

export async function deleteSession(sessionId: string): Promise<void> {
	state.error = null;
	try {
		const service = await getInterviewService();
		await service.deleteSession(sessionId);
		state.sessions = state.sessions.filter((s) => s.id !== sessionId);
		if (state.activeSession?.id === sessionId) {
			state.activeSession = null;
		}
	} catch (err) {
		state.error = err instanceof Error ? err.message : String(err);
	}
}

export function setAutoSpeak(enabled: boolean): void {
	state.autoSpeak = enabled;
	if (!enabled) {
		stopSpeaking();
	}
}

export function clearInterviewError(): void {
	state.error = null;
}

export function exportSessionMarkdown(sessionId?: string): void {
	const target = sessionId
		? state.sessions.find((s) => s.id === sessionId) ?? state.activeSession
		: state.activeSession;
	if (!target) return;
	const md = formatSessionMarkdown(target);
	const safeRole = target.role.toLowerCase().replace(/[^a-z0-9]+/g, '-');
	downloadTextFile(`mock-interview-${safeRole}-${target.id}.md`, md, 'text/markdown;charset=utf-8');
}

export async function summarizeJobDescription(
	jobDescription: string,
	onContentDelta?: (delta: string) => void,
): Promise<string> {
	const service = await getInterviewService();
	return service.summarizeJobDescription(jobDescription, { onContentDelta });
}

export async function summarizeResumeContext(
	resumeContext: string,
	onContentDelta?: (delta: string) => void,
): Promise<string> {
	const service = await getInterviewService();
	return service.summarizeResumeContext(resumeContext, { onContentDelta });
}

export async function saveLibraryDocument(options: {
	id?: string;
	kind: SavedDocumentKind;
	title?: string;
	content: string;
}): Promise<SavedDocument | null> {
	state.error = null;
	try {
		const service = await getInterviewService();
		const saved = await service.saveDocument(options);
		const idx = state.documents.findIndex(
			(d) => d.id === saved.id && d.kind === saved.kind,
		);
		if (idx >= 0) {
			state.documents[idx] = saved;
		} else {
			state.documents.unshift(saved);
		}
		state.documents.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
		return saved;
	} catch (err) {
		state.error = err instanceof Error ? err.message : String(err);
		return null;
	}
}

export async function deleteLibraryDocument(
	kind: SavedDocumentKind,
	id: string,
): Promise<void> {
	state.error = null;
	try {
		const service = await getInterviewService();
		await service.deleteDocument(kind, id);
		state.documents = state.documents.filter((d) => !(d.kind === kind && d.id === id));
	} catch (err) {
		state.error = err instanceof Error ? err.message : String(err);
	}
}

export async function suggestLibraryDocumentTitle(
	kind: SavedDocumentKind,
	content: string,
): Promise<string | null> {
	state.error = null;
	try {
		const service = await getInterviewService();
		return await service.suggestDocumentTitle(kind, content);
	} catch (err) {
		state.error = err instanceof Error ? err.message : String(err);
		return null;
	}
}

export function useInterviewState() {
	return {
		state: readonly(state),
		loadInterviewData,
		startInterview,
		openSession,
		submitAnswer,
		retryLastMessage,
		skipToNextQuestion,
		requestHint,
		finishInterview,
		deleteSession,
		setAutoSpeak,
		clearInterviewError,
		exportSessionMarkdown,
		summarizeJobDescription,
		summarizeResumeContext,
		saveLibraryDocument,
		deleteLibraryDocument,
		suggestLibraryDocumentTitle,
	};
}
