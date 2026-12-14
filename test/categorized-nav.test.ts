import { describe, expect, it } from 'vitest';
import {
	countMatchesByCategory,
	filterCategorizedSearch,
	type CategorizedNavItem,
	type CategorizedSearchItem,
} from '../frontend/src/components/ui/categorizedNav.js';
import {
	APP_SETTINGS_CATEGORIES,
	APP_SETTINGS_SEARCH_ITEMS,
	getAppSettingsCategories,
	getAppSettingsSearchItems,
} from '../frontend/src/components/settings/appSettingsRegistry.js';

const SAMPLE_CATEGORIES: readonly CategorizedNavItem[] = [
	{
		id: 'general',
		label: 'General',
		description: 'Basic workspace preferences',
		keywords: ['workspace', 'default'],
	},
	{
		id: 'appearance',
		label: 'Appearance',
		description: 'Theme and fonts',
		keywords: ['color', 'typography'],
	},
];

const SAMPLE_ITEMS: readonly CategorizedSearchItem[] = [
	{
		id: 'font-size',
		categoryId: 'appearance',
		label: 'Font Size',
		description: 'Adjust base text size',
		keywords: ['typography', 'scale'],
	},
	{
		id: 'default-ws',
		categoryId: 'general',
		label: 'Default Workspace',
		description: 'Choose startup workspace',
		keywords: ['startup'],
	},
];

describe('filterCategorizedSearch', () => {
	it('returns empty array for blank queries', () => {
		expect(filterCategorizedSearch('   ', SAMPLE_CATEGORIES, SAMPLE_ITEMS)).toEqual([]);
	});

	it('matches multi-word queries across category and item fields', () => {
		const matches = filterCategorizedSearch('theme scale', SAMPLE_CATEGORIES, SAMPLE_ITEMS);
		expect(matches).toHaveLength(1);
		expect(matches[0]?.item.id).toBe('font-size');
		expect(matches[0]?.categoryLabel).toBe('Appearance');
	});

	it('falls back to categories when no granular search items are provided', () => {
		const matches = filterCategorizedSearch('workspace', SAMPLE_CATEGORIES);
		expect(matches).toHaveLength(1);
		expect(matches[0]?.item.id).toBe('general');
	});

	it('counts matches per category accurately', () => {
		const matches = filterCategorizedSearch('ai', APP_SETTINGS_CATEGORIES, APP_SETTINGS_SEARCH_ITEMS);
		const counts = countMatchesByCategory(matches);
		expect(counts.ai).toBeGreaterThanOrEqual(2);
	});

	it('maps every APP_SETTINGS_SEARCH_ITEMS entry to a valid category', () => {
		const categoryIds = new Set(APP_SETTINGS_CATEGORIES.map((c) => c.id));
		for (const item of APP_SETTINGS_SEARCH_ITEMS) {
			expect(categoryIds.has(item.categoryId)).toBe(true);
		}
	});

	it('filters categories and search items when enabledCategories is provided', () => {
		const filteredCategories = getAppSettingsCategories({ enabledCategories: ['theme', 'ai'] });
		const filteredItems = getAppSettingsSearchItems({ enabledCategories: ['theme', 'ai'] });

		expect(filteredCategories.map((c) => c.id)).toEqual(['ai', 'theme']);
		expect(filteredItems.every((i) => i.categoryId === 'ai' || i.categoryId === 'theme')).toBe(
			true,
		);
	});
});
