import { z } from 'zod';
import {
	DEFAULT_VOICE,
	DEFAULT_VOICE_SPEED,
	isVoiceName,
	MAX_VOICE_SPEED,
	MIN_VOICE_SPEED,
	type VoiceName,
} from '../speech/voices.js';
import {
	DEFAULT_THINKING,
	isThinkingLevel,
	NAMED_THINKING_LEVELS,
	type ThinkingLevel,
} from '../llm/thinking.js';
import {
	DEFAULT_LLM_BACKEND,
	isKeylessLlmBackend,
	LLM_BACKENDS,
	type LlmBackend,
} from '../llm/backend.js';
import { PipelineError } from '../utils/errors.js';
import type { CredentialStore, SettingsStore } from '../ports.js';
import { THEME_FONT_FAMILIES } from './theme.js';

/**
 * App config is saved through a SettingsStore. It holds named AI integrations
 * and app-level settings (theme, voice/STT, thinking, UI). Secrets are never stored
 * here: an integration names the credential it uses, and the CredentialStore resolves it.
 */

const runnerSchema = z
	.strictObject({
		max_iterations: z.number().int().positive(),
		timeout_ms: z.number().int().positive(),
	})
	.partial();

export const integrationSchema = z
	.strictObject({
		base_url: z.string(),
		api_key_ref: z.string(),
		model: z.string().min(1),
		runner: runnerSchema.optional(),
		backend: z.enum(LLM_BACKENDS).optional(),
	})
	.superRefine((integration, ctx) => {
		// Keyless backends (`in-browser`, `cloud-demo`) need no user credential; HTTP providers do.
		if (!isKeylessLlmBackend(integration.backend) && integration.api_key_ref.length === 0) {
			ctx.addIssue({
				code: 'custom',
				path: ['api_key_ref'],
				message: 'api_key_ref is required unless the backend is in-browser or cloud-demo.',
			});
		}
	});

const themeConfigSchema = z.strictObject({
	name: z.string().min(1),
	colors: z
		.strictObject({
			background: z.string().min(1).optional(),
			surface: z.string().min(1).optional(),
			text: z.string().min(1).optional(),
			heading: z.string().min(1).optional(),
			border: z.string().min(1).optional(),
			accent: z.string().min(1).optional(),
			hover: z.string().min(1).optional(),
		})
		.optional(),
	radius: z.enum(['none', 'sm', 'md', 'lg', 'xl']).optional(),
	fontFamily: z.enum(THEME_FONT_FAMILIES).optional(),
	fontSize: z.enum(['sm', 'md', 'lg']).optional(),
	density: z.enum(['compact', 'comfortable', 'spacious']).optional(),
	padding: z.enum(['xs', 'sm', 'md', 'lg', 'xl']).optional(),
});

const savedThemeSchema = z.strictObject({
	label: z.string().trim().min(1),
	theme: themeConfigSchema,
});

const notificationsConfigSchema = z.strictObject({
	enabled: z.boolean().optional(),
	fire_when_closed: z.boolean().optional(),
});

export const syncConfigSchema = z.strictObject({
	enabled: z.boolean(),
	serverUrl: z.string().min(1),
	storeId: z.string().min(1),
	deviceId: z.string().min(1),
	serverKeyRef: z.string().min(1),
	encryptionKeyRef: z.string().min(1),
});

const sharedFields = {
	speech_enabled: z.boolean().optional(),
	persistent_sidebar: z.boolean().optional(),
	stt_model: z.string().min(1).optional(),
	thinking: z.union([z.enum(NAMED_THINKING_LEVELS)]).optional(),
	voice: z
		.strictObject({
			speaker: z.string().refine(isVoiceName, 'Unknown voice').optional(),
			speed: z.number().min(MIN_VOICE_SPEED).max(MAX_VOICE_SPEED).optional(),
		})
		.optional(),
	theme: themeConfigSchema.optional(),
	saved_themes: z.record(z.string(), savedThemeSchema).optional(),
	notifications: notificationsConfigSchema.optional(),
	sync: syncConfigSchema.optional(),
};

export const appConfigSchema = z.strictObject({
	...sharedFields,
	integrations: z.record(z.string(), integrationSchema),
	selected_integration: z.string().trim().optional(),
});

const storedAppConfigSchema = z.strictObject({
	...sharedFields,
	integrations: z.record(z.string(), integrationSchema).optional(),
	selected_integration: z.string().trim().optional(),
});

export type AppConfig = z.infer<typeof appConfigSchema>;
export type Integration = z.infer<typeof integrationSchema>;
export type SyncConfig = z.infer<typeof syncConfigSchema>;
export type ThemeSettings = NonNullable<AppConfig['theme']>;
export interface VoiceSettings {
	speaker: VoiceName;
	speed: number;
}
export interface NotificationSettings {
	enabled: boolean;
	fireWhenClosed: boolean;
}

const DEFAULT_PROVIDER = 'ollama';
const DEFAULT_MODEL = 'gemma4:e2b';
const DEFAULT_RUNNER = { max_iterations: 6, timeout_ms: 120000 };

// The provider name is upper-cased into the env names that hold its base URL and API key.
const PROVIDER_NAME_PATTERN = /^[a-zA-Z][a-zA-Z0-9_]*$/;

/** The env name holding an integration's base URL. Used only to migrate older settings. */
function legacyBaseUrlName(name: string): string {
	return `OPENAI_${name.toUpperCase()}_BASE_URL`;
}

function apiKeyRefFor(name: string): string {
	return `OPENAI_${name.toUpperCase()}_API_KEY`;
}

/**
 * Converts a stored document to the current shape.
 */
async function normalizeStored(
	stored: z.infer<typeof storedAppConfigSchema>,
	credentials: CredentialStore,
): Promise<AppConfig> {
	const { integrations, selected_integration, ...rest } = stored;
	if (integrations) {
		return { ...rest, integrations, selected_integration };
	}
	return {
		...rest,
		integrations: {
			[DEFAULT_PROVIDER]: {
				base_url: await credentials.lookup(legacyBaseUrlName(DEFAULT_PROVIDER)) ?? '',
				api_key_ref: apiKeyRefFor(DEFAULT_PROVIDER),
				model: DEFAULT_MODEL,
				runner: DEFAULT_RUNNER,
			},
		},
		selected_integration: DEFAULT_PROVIDER,
	};
}

export interface AgentSettings {
	provider: string;
	baseUrl: string;
	apiKey: string;
	apiKeyRef: string;
	model: string;
	maxIterations: number;
	timeoutMs: number;
	thinking: ThinkingLevel;
	backend: LlmBackend;
}

/** Reads and writes the app config. The settings and credentials are injected. */
export class AppConfigStore {
	constructor(
		private readonly settings: SettingsStore,
		private readonly credentials: CredentialStore,
	) {}

	/**
	 * App config is NOT specific to any workspace. It contains a record of existing workspaces,
	 * the selected workspace, the AI integrations, and other application-level settings.
	 */
	async hasSaved(): Promise<boolean> {
		return (await this.settings.read()) !== null;
	}

	async get(): Promise<AppConfig> {
		const saved = await this.settings.read();
		const stored = saved === null ? {} : storedAppConfigSchema.parse(saved);
		return await normalizeStored(stored, this.credentials);
	}

	async save(config: AppConfig): Promise<void> {
		appConfigSchema.parse(config);
		await this.settings.write(config);
	}

	/** Reads the settings, applies a pure change, and saves the result. */
	async update(change: (config: AppConfig) => AppConfig): Promise<AppConfig> {
		const updated = change(await this.get());
		await this.save(updated);
		return updated;
	}

	/** Selects a provider. A new provider is created with the base URL from its legacy env name. */
	async selectProvider(name: string): Promise<void> {
		const trimmed = validateProviderName(name);
		const found = await this.credentials.lookup(legacyBaseUrlName(trimmed));
		await this.update((config) =>
			AppSettings.chooseProvider(config, trimmed, found ?? ''),
		);
	}

	/** Voice settings from the app config, with defaults for any missing keys. */
	async getVoiceSettings(): Promise<VoiceSettings> {
		return AppVoiceSettings.voiceSettingsOf(await this.get());
	}

	/** The default thinking level from the app config. Thinking is off when the key is missing. */
	async getThinkingLevel(): Promise<ThinkingLevel> {
		return (await this.get()).thinking ?? DEFAULT_THINKING;
	}

	/**
	 * The selected integration's settings, with defaults for missing runner keys. The base URL
	 * and API key may be empty; the agent runner reports that.
	 */
	async getAgentSettings(): Promise<AgentSettings> {
		const app = await this.get();
		const name = app.selected_integration ?? '';
		const integration = app.integrations[name];
		const apiKey = integration ? await this.credentials.lookup(integration.api_key_ref) : undefined;
		return {
			provider: name,
			baseUrl: integration?.base_url ?? '',
			apiKey: apiKey ?? '',
			apiKeyRef: integration?.api_key_ref ?? '',
			model: integration?.model ?? '',
			maxIterations: integration?.runner?.max_iterations ?? DEFAULT_RUNNER.max_iterations,
			timeoutMs: integration?.runner?.timeout_ms ?? DEFAULT_RUNNER.timeout_ms,
			thinking: app.thinking ?? DEFAULT_THINKING,
			backend: integration?.backend ?? DEFAULT_LLM_BACKEND,
		};
	}
}

function validateProviderName(name: string): string {
	const trimmed = name.trim();
	if (!PROVIDER_NAME_PATTERN.test(trimmed)) {
		throw new PipelineError(
			`Invalid provider name "${name}". Use letters, digits, and underscores, starting with a letter.`,
			'invalid',
		);
	}
	return trimmed;
}

export class AppVoiceSettings {
	static setVoiceSpeaker(config: AppConfig, speaker: string): AppConfig {
		if (!isVoiceName(speaker)) {
			throw new PipelineError(`Unknown voice "${speaker}".`, 'invalid');
		}
		return { ...config, voice: { ...config.voice, speaker } };
	}

	static setVoiceSpeed(config: AppConfig, speed: number): AppConfig {
		if (!(speed >= MIN_VOICE_SPEED && speed <= MAX_VOICE_SPEED)) {
			throw new PipelineError(
				`Voice speed must be between ${MIN_VOICE_SPEED} and ${MAX_VOICE_SPEED}.`,
				'invalid',
			);
		}
		return { ...config, voice: { ...config.voice, speed } };
	}

	static setSpeechEnabled(config: AppConfig, enabled: boolean): AppConfig {
		return { ...config, speech_enabled: enabled };
	}

	static setSttModel(config: AppConfig, model: string): AppConfig {
		const trimmed = model.trim();
		if (trimmed === '') {
			throw new PipelineError('STT model name cannot be empty.', 'invalid');
		}
		return { ...config, stt_model: trimmed };
	}

	static sttModelOf(config: AppConfig): string | undefined {
		return config.stt_model;
	}

	/** Voice settings from the config, with defaults for any missing keys. */
	static voiceSettingsOf(config: AppConfig): VoiceSettings {
		const voice = config.voice;
		return {
			speaker: voice?.speaker && isVoiceName(voice.speaker) ? voice.speaker : DEFAULT_VOICE,
			speed: voice?.speed ?? DEFAULT_VOICE_SPEED,
		};
	}
}

export class AppNotificationSettings {
	static settingsOf(config: AppConfig): NotificationSettings {
		return {
			enabled: config.notifications?.enabled ?? true,
			fireWhenClosed: config.notifications?.fire_when_closed ?? true,
		};
	}

	static setEnabled(config: AppConfig, enabled: boolean): AppConfig {
		return {
			...config,
			notifications: { ...config.notifications, enabled },
		};
	}

	static setFireWhenClosed(config: AppConfig, fire_when_closed: boolean): AppConfig {
		return {
			...config,
			notifications: { ...config.notifications, fire_when_closed },
		};
	}
}

/**
 * Pure settings edits. Each method takes an immutable {@link AppConfig} and returns a new one with
 * exactly one field changed, throwing `PipelineError` on invalid input. Kept as static methods so
 * there is no shared mutable state — the edits are pure functions of the config they receive.
 */
export class AppSettings {
	private constructor(private readonly config: AppConfig) { }

	/**
	 * Creates a new `AppSettings` instance wrapping the given `AppConfig`.
	 * This allows for fluent and type-safe editing of the app settings.
	 */
	static of(config: AppConfig): AppSettings {
		return new AppSettings(config);
	}

	/** Selects an integration, creating it with the given base URL if it does not exist yet. */
	static chooseProvider(config: AppConfig, name: string, baseUrl: string): AppConfig {
		const trimmed = validateProviderName(name);
		const current = config.selected_integration
			? config.integrations[config.selected_integration]
			: undefined;
		const existing = config.integrations[trimmed] ?? {
			base_url: baseUrl,
			api_key_ref: apiKeyRefFor(trimmed),
			model: current?.model ?? DEFAULT_MODEL,
			runner: current?.runner,
		};
		return {
			...config,
			integrations: { ...config.integrations, [trimmed]: existing },
			selected_integration: trimmed,
		};
	}

	/**
	 * Sets the model of the selected integration.
	 * Throws a `PipelineError` if no integration is selected or if the model name is empty.
	 */
	static setModel(config: AppConfig, model: string): AppConfig {
		const trimmed = model.trim();
		if (trimmed === '') {
			throw new PipelineError('Model name cannot be empty.', 'invalid');
		}
		const name = config.selected_integration;
		const integration = name ? config.integrations[name] : undefined;
		if (!name || !integration) {
			throw new PipelineError('No AI integration is selected.', 'conflict');
		}
		return {
			...config,
			integrations: { ...config.integrations, [name]: { ...integration, model: trimmed } },
		};
	}

	static setThinkingLevel(config: AppConfig, level: unknown): AppConfig {
		if (!isThinkingLevel(level)) {
			throw new PipelineError(`Unknown thinking level "${String(level)}".`, 'invalid');
		}
		return { ...config, thinking: level };
	}

}
