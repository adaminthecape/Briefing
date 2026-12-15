import type {
	CategorizedNavItem,
	CategorizedSearchItem,
} from '@/components/ui/categorizedNav.js';

export type AppSettingsCategoryId = 'ai' | 'speech' | 'sync' | 'theme' | 'advanced';

/** Top-level categories for the App Settings navigation container. */
export const APP_SETTINGS_CATEGORIES: readonly CategorizedNavItem[] = [
	{
		id: 'ai',
		label: 'AI Integrations',
		description: 'Configure AI providers, API keys, and active models.',
		icon: 'ai',
		keywords: ['ai', 'integration', 'openai', 'model', 'api key', 'provider'],
	},
	{
		id: 'speech',
		label: 'Speech & Voice',
		description: 'Enable voice dictation, select Whisper STT models, and test microphone input.',
		icon: 'mic',
		keywords: ['speech', 'voice', 'stt', 'dictation', 'whisper', 'microphone', 'audio'],
	},
	{
		id: 'sync',
		label: 'Sync',
		description: 'Configure end-to-end encrypted multi-device sync. Requires a sync-server setup.',
		icon: 'cloud',
		keywords: ['sync', 'cloud', 'multi-device', 'encryption', 'server', 'backup'],
	},
	{
		id: 'theme',
		label: 'Appearance',
		description: 'Customize presets, colours, border radius, typography, and spacing.',
		icon: 'palette',
		keywords: ['theme', 'color', 'colour', 'dark', 'light', 'font', 'radius', 'padding', 'style'],
	},
	{
		id: 'advanced',
		label: 'Advanced',
		description: 'Experimental tools, diagnostics, data reset, and settings.json inspection.',
		icon: 'ai',
		keywords: [
			'advanced',
			'experimental',
			'voice',
			'tts',
			'kokoro',
			'test',
			'diagnostics',
			'settings.json',
			'config',
			'raw',
			'json',
			'clear',
			'reset',
			'delete',
			'data',
			'cache',
			'storage',
			'privacy',
		],
	},
];

/** Granular searchable options mapped to their parent App Settings category. */
export const APP_SETTINGS_SEARCH_ITEMS: readonly CategorizedSearchItem[] = [
	{
		id: 'easy-setup',
		categoryId: 'ai',
		label: 'Easy Setup',
		description: 'View your active model, check device hardware readiness, and pick a recommended model.',
		keywords: ['easy setup', 'hardware', 'webgpu', 'recommended', 'beginner', 'model'],
	},
	{
		id: 'integration-list',
		categoryId: 'ai',
		label: 'AI Integrations',
		description: 'Select, edit, or remove configured AI providers and API keys.',
		keywords: ['provider', 'api key', 'secret', 'base url', 'model', 'thinking'],
	},
	{
		id: 'add-integration',
		categoryId: 'ai',
		label: 'Add AI Integration',
		description: 'Connect a new OpenAI-compatible AI provider.',
		keywords: ['new', 'add', 'provider', 'endpoint'],
	},
	{
		id: 'speech-voice-setup',
		categoryId: 'speech',
		label: 'Easy Voice Setup',
		description: 'Preview and choose your default voice for spoken briefings and chat read-aloud.',
		keywords: ['voice', 'tts', 'read aloud', 'kokoro', 'easy setup', 'speaker'],
	},
	{
		id: 'speech-enable',
		categoryId: 'speech',
		label: 'Enable Speech Input',
		description: 'Toggle microphone dictation across the app.',
		keywords: ['mic', 'dictation', 'enable', 'disable'],
	},
	{
		id: 'speech-model',
		categoryId: 'speech',
		label: 'Whisper STT Model',
		description: 'Choose the speech-to-text model used for transcription.',
		keywords: ['whisper', 'model', 'stt', 'transcribe'],
	},
	{
		id: 'sync-config',
		categoryId: 'sync',
		label: 'Multi-Device Sync',
		description: 'Configure sync-server URL, store ID, server key, and E2EE encryption key.',
		keywords: ['sync', 'server', 'encryption', 'key', 'device', 'push', 'pull'],
	},
	{
		id: 'theme-presets',
		categoryId: 'theme',
		label: 'Theme Presets & Colours',
		description: 'Switch between built-in palettes or customize individual theme colours.',
		keywords: ['preset', 'dark', 'light', 'accent', 'background', 'palette'],
	},
	{
		id: 'theme-typography',
		categoryId: 'theme',
		label: 'Typography, Radius & Spacing',
		description: 'Adjust font family, font size, corner radius, and padding scale.',
		keywords: ['font', 'size', 'radius', 'padding', 'spacing'],
	},
	{
		id: 'theme-sidebar',
		categoryId: 'theme',
		label: 'Persistent Desktop Sidebar',
		description: 'Keep the navigation sidebar docked open on wide screens.',
		keywords: ['sidebar', 'layout', 'drawer', 'desktop'],
	},
	{
		id: 'advanced-voice-test',
		categoryId: 'advanced',
		label: 'Voice Model Test',
		description: 'Test local neural TTS models (Kokoro-82M, MMS-TTS) and Web Speech voices.',
		keywords: ['tts', 'voice', 'kokoro', 'mms', 'speech', 'audio'],
	},
	{
		id: 'advanced-settings-json',
		categoryId: 'advanced',
		label: 'Settings File (settings.json)',
		description: 'Inspect the raw application configuration JSON.',
		keywords: ['json', 'config', 'settings.json', 'raw'],
	},
	{
		id: 'advanced-clear-data',
		categoryId: 'advanced',
		label: 'Clear All Data',
		description:
			'Delete all saved briefings, settings, preferences, and cached models on this device to start fresh.',
		keywords: ['clear', 'reset', 'delete', 'wipe', 'data', 'storage', 'cache', 'privacy', 'demo'],
	},
];

export function getAppSettingsCategories(options?: {
	enabledCategories?: readonly AppSettingsCategoryId[];
}): CategorizedNavItem[] {
	if (!options?.enabledCategories) {
		return [...APP_SETTINGS_CATEGORIES];
	}
	const allowed = new Set(options.enabledCategories);
	return APP_SETTINGS_CATEGORIES.filter((c) => allowed.has(c.id as AppSettingsCategoryId));
}

export function getAppSettingsSearchItems(options?: {
	enabledCategories?: readonly AppSettingsCategoryId[];
}): CategorizedSearchItem[] {
	if (!options?.enabledCategories) {
		return [...APP_SETTINGS_SEARCH_ITEMS];
	}
	const allowed = new Set(options.enabledCategories);
	return APP_SETTINGS_SEARCH_ITEMS.filter((item) =>
		allowed.has(item.categoryId as AppSettingsCategoryId),
	);
}
