import type { AppConfig, AppConfigStore, SyncConfig } from '../config/app-config.js';
import { isKeylessLlmBackend } from '../llm/backend.js';
import type { ChatMessage, LlmClient } from '../llm/openai.js';
import type { ToolContext, ToolRegistry } from '../llm/tools/index.js';
import type {
	ArticleExtractor,
	CredentialStore,
	FileSystemInterface,
	FolderInspector,
	SttClient,
	SttModelInfo,
	SttTranscribeOptions,
} from '../ports.js';
import { importSyncKey } from '../sync/crypto.js';
import { SyncClient } from '../sync/SyncClient.js';
import { SyncEngine, type SyncRunResult } from '../sync/SyncEngine.js';
import { SyncJournal, SyncTrackingFs } from '../sync/SyncTrackingFs.js';
import { AppError, createAbortError } from '../utils/errors.js';
import { parseJson } from '../utils/json.js';

export interface AppServiceDeps {
	config: AppConfigStore;
	credentials: CredentialStore;
	llm: LlmClient;
	fs: FileSystemInterface;
	folderInspector: FolderInspector;
	stt?: SttClient;
	articleExtractor?: ArticleExtractor;
}

export interface ChatToolEvent {
	name: string;
	ok: boolean;
	summary?: string;
}

export interface ChatOptions<C extends ToolContext = ToolContext> {
	systemPrompt?: string;
	tools?: ToolRegistry<C>;
	toolContext?: C;
	maxIterations?: number;
	onContentDelta?: (delta: string) => void;
	onReasoningDelta?: (delta: string) => void;
	onToolCall?: (tool: ChatToolEvent) => void;
	signal?: AbortSignal;
}

export interface ChatResult {
	reply: string;
	reasoning?: string | null;
	model?: string;
	toolEvents: ChatToolEvent[];
	toolErrors: number;
}

/**
 * Generic application service providing config, credentials, LLM chat, STT, and file system access.
 */
export class AppService {
	readonly config: AppConfigStore;
	readonly credentials: CredentialStore;
	readonly llm: LlmClient;
	readonly fs: FileSystemInterface;
	readonly folderInspector: FolderInspector;
	readonly stt?: SttClient;
	readonly articleExtractor?: ArticleExtractor;
	private cachedToken: { key: string; token: string; expiresAt: number } | null = null;
	private activeJournal: { key: string; journal: SyncJournal; trackedFs: SyncTrackingFs } | null =
		null;

	constructor(deps: AppServiceDeps) {
		this.config = deps.config;
		this.credentials = deps.credentials;
		this.llm = deps.llm;
		this.fs = deps.fs;
		this.folderInspector = deps.folderInspector;
		this.stt = deps.stt;
		this.articleExtractor = deps.articleExtractor;
	}

	async getAppConfig(): Promise<AppConfig> {
		return this.config.get();
	}

	async saveAppConfig(next: AppConfig): Promise<void> {
		await this.config.save(next);
	}

	async updateAppConfig(change: (current: AppConfig) => AppConfig): Promise<AppConfig> {
		return this.config.update(change);
	}

	async modelChoices(): Promise<{ models: string[]; reason?: string }> {
		const agent = await this.config.getAgentSettings();
		if (!isKeylessLlmBackend(agent.backend) && !agent.baseUrl) {
			return { models: [], reason: 'No base URL configured for the selected AI provider.' };
		}
		try {
			const models = await this.llm.listModels({
				backend: agent.backend,
				baseUrl: agent.baseUrl,
				apiKey: agent.apiKey,
				apiKeyRef: agent.apiKeyRef,
				timeoutMs: agent.timeoutMs,
			});
			return { models };
		} catch (err) {
			return {
				models: [],
				reason: err instanceof Error ? err.message : String(err),
			};
		}
	}

	async hasSecret(keyRef: string): Promise<boolean> {
		if (this.credentials.has) {
			return this.credentials.has(keyRef);
		}
		return (await this.credentials.lookup(keyRef)) !== undefined;
	}

	async setSecret(keyRef: string, value: string): Promise<void> {
		if (!this.credentials.set) {
			throw new AppError('Credential storage is not supported on this platform.', 'invalid');
		}
		await this.credentials.set(keyRef, value);
	}

	async deleteSecret(keyRef: string): Promise<void> {
		if (!this.credentials.delete) {
			throw new AppError('Credential deletion is not supported on this platform.', 'invalid');
		}
		await this.credentials.delete(keyRef);
	}

	async listSttModels(): Promise<SttModelInfo[]> {
		if (!this.stt) {
			return [];
		}
		return this.stt.listModels();
	}

	async transcribeAudio(samples: Float32Array, options?: SttTranscribeOptions): Promise<string> {
		if (!this.stt) {
			throw new AppError('Speech-to-text is not available on this platform.', 'invalid');
		}
		return this.stt.transcribe(samples, options);
	}

	/**
	 * Returns a `SyncTrackingFs` when sync is configured and enabled, or the raw `fs` otherwise.
	 */
	async getTrackedFs(): Promise<FileSystemInterface> {
		const cfg = await this.config.get();
		if (!cfg.sync?.enabled) {
			return this.fs;
		}
		const encKey = await this.credentials.lookup(cfg.sync.encryptionKeyRef);
		if (!encKey) {
			return this.fs;
		}
		const cacheKey = `${cfg.sync.storeId}:${encKey}`;
		if (this.activeJournal?.key === cacheKey) {
			return this.activeJournal.trackedFs;
		}
		const keyBundle = await importSyncKey(encKey);
		const journal = new SyncJournal(this.fs, keyBundle);
		const trackedFs = new SyncTrackingFs(this.fs, journal);
		this.activeJournal = { key: cacheKey, journal, trackedFs };
		return trackedFs;
	}

	private async resolveSyncToken(sync: SyncConfig, serverKey: string): Promise<string> {
		const cacheKey = `${sync.serverUrl}:${serverKey}`;
		if (this.cachedToken && this.cachedToken.key === cacheKey && Date.now() < this.cachedToken.expiresAt) {
			return this.cachedToken.token;
		}
		const baseUrl = sync.serverUrl.replace(/\/+$/, '');
		let res: Response;
		try {
			res = await fetch(`${baseUrl}/auth/token`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ apiKey: serverKey, deviceName: sync.deviceId }),
			});
		} catch (err) {
			const detail = err instanceof Error ? err.message : String(err);
			throw new AppError(`Cannot reach sync server at ${baseUrl}: ${detail}`, 'failed');
		}
		if (!res.ok) {
			throw new AppError(`Sync server authentication failed (HTTP ${res.status}).`, 'failed');
		}
		const body = (await res.json()) as { token?: string; expiresIn?: number };
		if (!body.token) {
			throw new AppError('Sync server did not return an auth token.', 'failed');
		}
		const ttlMs = ((body.expiresIn ?? 3600) - 60) * 1000;
		this.cachedToken = {
			key: cacheKey,
			token: body.token,
			expiresAt: Date.now() + Math.max(10_000, ttlMs),
		};
		return body.token;
	}

	/**
	 * Runs one E2EE pull/push sync cycle against the configured `sync-server`.
	 */
	async syncNow(): Promise<SyncRunResult> {
		const cfg = await this.config.get();
		if (!cfg.sync?.enabled) {
			throw new AppError('Sync is not enabled. Configure it in Settings → Sync.', 'invalid');
		}
		const serverKey = await this.credentials.lookup(cfg.sync.serverKeyRef);
		if (!serverKey) {
			throw new AppError('Missing sync server key in credential store.', 'invalid');
		}
		const encKey = await this.credentials.lookup(cfg.sync.encryptionKeyRef);
		if (!encKey) {
			throw new AppError('Missing sync encryption key in credential store.', 'invalid');
		}

		const keyBundle = await importSyncKey(encKey);
		const journal = new SyncJournal(this.fs, keyBundle);
		const client = new SyncClient({
			baseUrl: cfg.sync.serverUrl,
			remoteId: cfg.sync.storeId,
			getToken: () => this.resolveSyncToken(cfg.sync!, serverKey),
		});
		const engine = new SyncEngine({
			fs: this.fs,
			deviceId: cfg.sync.deviceId,
			keyBundle,
			journal,
			client,
		});
		return engine.syncOnce();
	}

	async chat<C extends ToolContext = ToolContext>(
		history: readonly ChatMessage[],
		options: ChatOptions<C> = {},
	): Promise<ChatResult> {
		const agent = await this.config.getAgentSettings();
		if (!agent.provider) {
			throw new AppError(
				'No AI integration is selected. Configure one in Settings → AI Integrations.',
				'invalid',
			);
		}
		if (!isKeylessLlmBackend(agent.backend)) {
			const trimmedUrl = agent.baseUrl.trim();
			if (!trimmedUrl) {
				throw new AppError(
					`No base URL configured for "${agent.provider}". Set one in Settings → AI Integrations.`,
					'invalid',
				);
			}
			if (!/^https?:\/\//i.test(trimmedUrl)) {
				throw new AppError(
					`Invalid base URL "${trimmedUrl}" for "${agent.provider}". It must start with http:// or https://.`,
					'invalid',
				);
			}
		}
		if (!agent.model.trim()) {
			throw new AppError(
				`No model selected for "${agent.provider}". Choose a model in Settings or the sidebar.`,
				'invalid',
			);
		}
		const tools = options.tools ?? {};
		const toolDefinitions = Object.values(tools).map((t) => t.definition);
		const messages: ChatMessage[] = [];
		if (options.systemPrompt) {
			messages.push({ role: 'system', content: options.systemPrompt });
		}
		messages.push(...history);

		const toolEvents: ChatToolEvent[] = [];
		let toolErrors = 0;
		const maxIterations = Math.max(1, options.maxIterations ?? agent.maxIterations);

		for (let i = 0; i < maxIterations; i++) {
			if (options.signal?.aborted) {
				throw createAbortError();
			}
			const reply = await this.llm.chat({
				backend: agent.backend,
				baseUrl: agent.baseUrl,
				apiKey: agent.apiKey,
				apiKeyRef: agent.apiKeyRef,
				model: agent.model,
				messages,
				tools: toolDefinitions,
				timeoutMs: agent.timeoutMs,
				thinking: agent.thinking,
				onContentDelta: options.onContentDelta,
				onReasoningDelta: options.onReasoningDelta,
				signal: options.signal,
			});

			if (reply.toolCalls.length === 0) {
				return {
					reply: reply.content,
					reasoning: reply.reasoning,
					model: agent.model,
					toolEvents,
					toolErrors,
				};
			}

			messages.push({
				role: 'assistant',
				content: reply.content,
				reasoning: reply.reasoning,
				toolCalls: reply.toolCalls,
			});

			const ctx = (options.toolContext ?? { fs: this.fs }) as C;
			for (const call of reply.toolCalls) {
				if (options.signal?.aborted) {
					throw createAbortError();
				}
				const tool = tools[call.name];
				if (!tool) {
					toolErrors++;
					const event: ChatToolEvent = { name: call.name, ok: false, summary: 'Unknown tool' };
					toolEvents.push(event);
					options.onToolCall?.(event);
					messages.push({
						role: 'tool',
						toolCallId: call.id,
						content: JSON.stringify({ error: `Unknown tool: ${call.name}` }),
					});
					continue;
				}
				try {
					const rawArgs = call.arguments
						? parseJson(call.arguments, `Tool "${call.name}" arguments`)
						: {};
					const result = await tool.invoke(rawArgs, ctx);
					const event: ChatToolEvent = { name: call.name, ok: true };
					toolEvents.push(event);
					options.onToolCall?.(event);
					messages.push({
						role: 'tool',
						toolCallId: call.id,
						content: JSON.stringify(result ?? { ok: true }),
					});
				} catch (err) {
					toolErrors++;
					const message = err instanceof Error ? err.message : String(err);
					const event: ChatToolEvent = { name: call.name, ok: false, summary: message };
					toolEvents.push(event);
					options.onToolCall?.(event);
					messages.push({
						role: 'tool',
						toolCallId: call.id,
						content: JSON.stringify({ error: message }),
					});
				}
			}
		}

		if (options.signal?.aborted) {
			throw createAbortError();
		}
		// Tool budget reached: make one final call with tools disabled so the model produces a user-facing reply.
		const finalReply = await this.llm.chat({
			backend: agent.backend,
			baseUrl: agent.baseUrl,
			apiKey: agent.apiKey,
			apiKeyRef: agent.apiKeyRef,
			model: agent.model,
			messages,
			tools: [],
			timeoutMs: agent.timeoutMs,
			thinking: agent.thinking,
			onContentDelta: options.onContentDelta,
			onReasoningDelta: options.onReasoningDelta,
			signal: options.signal,
		});
		return {
			reply: finalReply.content,
			reasoning: finalReply.reasoning,
			model: agent.model,
			toolEvents,
			toolErrors,
		};
	}
}
