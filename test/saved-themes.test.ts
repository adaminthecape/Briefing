import { describe, expect, it } from 'vitest';
import { appConfigSchema } from '../src/core/config/app-config.js';
import { resolveTheme } from '../src/core/config/theme.js';

describe('saved_themes in appConfigSchema', () => {
	it('accepts saved_themes alongside active theme in app settings', () => {
		const parsed = appConfigSchema.parse({
			integrations: {},
			theme: {
				name: 'light',
			},
			saved_themes: {
				'cozy-dark': {
					label: 'Cozy Dark',
					theme: {
						name: 'dark',
						colors: {
							accent: '#ff6b6b',
						},
						radius: 'lg',
						fontFamily: 'inter',
						fontSize: 'md',
						padding: 'lg',
					},
				},
			},
		});

		expect(parsed.saved_themes?.['cozy-dark']?.label).toBe('Cozy Dark');
		const resolved = resolveTheme(parsed.saved_themes?.['cozy-dark']?.theme);
		expect(resolved.colors.accent).toBe('#ff6b6b');
		expect(resolved.radiusPreset).toBe('lg');
		expect(resolved.fontFamilyKey).toBe('inter');
		expect(resolved.paddingKey).toBe('lg');
	});

	it('rejects saved_themes entries with a blank label', () => {
		expect(() =>
			appConfigSchema.parse({
				workspaces: {},
				integrations: {},
				saved_themes: {
					bad: {
						label: '   ',
						theme: { name: 'dark' },
					},
				},
			}),
		).toThrow();
	});
});
