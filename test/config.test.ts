import { describe, expect, it } from 'vitest';
import {
	AppConfigStore,
	AppSettings,
	AppVoiceSettings,
	type AppConfig,
} from '../src/core/config/app-config.js';
import { credentials, memorySettings } from './helpers.js';

const ollamaOnly = JSON.stringify({
	selected_integration: 'ollama',
	integrations: {
		ollama: { base_url: 'http://localhost:11434/v1', api_key_ref: 'OLLAMA_KEY', model: 'qwen' },
	},
});

describe('AppConfigStore', () => {
	it('uses the default integration when no settings have been saved', async () => {
		const config = new AppConfigStore(memorySettings(), credentials());
		await expect(config.get()).resolves.toMatchObject({
			selected_integration: 'ollama',
			integrations: { ollama: { model: 'gemma4:e2b' } },
		});
	});

	it('resolves the API key by reference, and never stores the key in settings', async () => {
		const settings = memorySettings(
			JSON.stringify({
				selected_integration: 'ollama',
				integrations: {
					ollama: { base_url: 'http://x/v1', api_key_ref: 'MY_KEY', model: 'm' },
				},
			}),
		);
		const config = new AppConfigStore(settings, credentials({ MY_KEY: 'secret' }));

		await expect(config.getAgentSettings()).resolves.toMatchObject({
			provider: 'ollama',
			baseUrl: 'http://x/v1',
			apiKey: 'secret',
			model: 'm',
			maxIterations: 6,
			timeoutMs: 120000,
		});
		expect(settings.text).not.toContain('secret');
	});

	it('creates a new integration on select, with its base URL from the environment and the current model', async () => {
		const settings = memorySettings(ollamaOnly);
		const config = new AppConfigStore(
			settings,
			credentials({ OPENAI_OPENROUTER_BASE_URL: 'https://openrouter.ai/api/v1' }),
		);

		await config.selectProvider('openrouter');

		const app = await config.get();
		expect(app.selected_integration).toBe('openrouter');
		expect(app.integrations.openrouter).toEqual({
			base_url: 'https://openrouter.ai/api/v1',
			api_key_ref: 'OPENAI_OPENROUTER_API_KEY',
			model: 'qwen',
		});
		await expect(config.selectProvider('local-ai')).rejects.toThrow(/Invalid provider name/);
	});
});

describe('settings edits', () => {
	const base: AppConfig = {
		selected_integration: 'ollama',
		integrations: { ollama: { base_url: '', api_key_ref: 'K', model: 'm' } },
	};

	it('rejects a blank model and trims a valid one', () => {
		expect(() => AppSettings.setModel(base, '   ')).toThrow('Model name cannot be empty.');
		expect(AppSettings.setModel(base, ' qwen3:8b ').integrations.ollama?.model).toBe('qwen3:8b');
	});

	it('refuses to set a model when no integration is selected', () => {
		expect(() => AppSettings.setModel({ ...base, selected_integration: undefined }, 'x')).toThrow(
			'No AI integration is selected.',
		);
	});

	it('sets a known voice, a speed in range, and a thinking level, and rejects invalid ones', () => {
		expect(AppVoiceSettings.setVoiceSpeaker(base, 'am_adam').voice).toEqual({ speaker: 'am_adam' });
		expect(() => AppVoiceSettings.setVoiceSpeaker(base, 'nobody')).toThrow('Unknown voice "nobody".');
		expect(AppVoiceSettings.setVoiceSpeed(base, 1.25).voice).toEqual({ speed: 1.25 });
		expect(() => AppVoiceSettings.setVoiceSpeed(base, Number.NaN)).toThrow(/Voice speed must be between/);
		expect(AppVoiceSettings.setSttModel(base, ' ggml-base.en.bin ').stt_model).toBe('ggml-base.en.bin');
		expect(() => AppVoiceSettings.setSttModel(base, '   ')).toThrow('STT model name cannot be empty.');
		expect(AppSettings.setThinkingLevel(base, 'low').thinking).toBe('low');
		expect(() => AppSettings.setThinkingLevel(base, 'extreme')).toThrow(/Unknown thinking level/);
	});
});
