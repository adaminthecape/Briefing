import type { AppIconName } from '@/services/icons.js';

/** Descriptor for a top-level category in `UiCategorizedNav`. */
export interface CategorizedNavItem {
	id: string;
	label: string;
	description?: string;
	icon?: AppIconName;
	keywords?: string[];
}

/** Descriptor for a searchable option within a category. */
export interface CategorizedSearchItem {
	id: string;
	categoryId: string;
	label: string;
	description?: string;
	keywords?: string[];
}

/** A matched search item enriched with its parent category metadata. */
export interface CategorizedSearchMatch {
	item: CategorizedSearchItem;
	categoryLabel: string;
	categoryIcon?: AppIconName;
}

function matchesAllTokens(haystack: string, tokens: readonly string[]): boolean {
	return tokens.every((token) => haystack.includes(token));
}

/**
 * Filters `items` (or `categories` when `items` is empty) against a space-separated
 * search query, returning matches enriched with category metadata.
 */
export function filterCategorizedSearch(
	query: string,
	categories: readonly CategorizedNavItem[],
	items: readonly CategorizedSearchItem[] = [],
): CategorizedSearchMatch[] {
	const normalized = query.trim().toLowerCase();
	if (!normalized) {
		return [];
	}

	const tokens = normalized.split(/\s+/).filter(Boolean);
	const categoryMap = new Map(categories.map((cat) => [cat.id, cat]));

	const source: readonly CategorizedSearchItem[] =
		items.length > 0
			? items
			: categories.map((cat) => ({
					id: cat.id,
					categoryId: cat.id,
					label: cat.label,
					description: cat.description,
					keywords: cat.keywords,
				}));

	const matches: CategorizedSearchMatch[] = [];
	for (const item of source) {
		const category = categoryMap.get(item.categoryId);
		const haystack = [
			category?.label ?? '',
			category?.description ?? '',
			...(category?.keywords ?? []),
			item.label,
			item.description ?? '',
			...(item.keywords ?? []),
		]
			.join(' ')
			.toLowerCase();

		if (matchesAllTokens(haystack, tokens)) {
			matches.push({
				item,
				categoryLabel: category?.label ?? item.categoryId,
				categoryIcon: category?.icon,
			});
		}
	}

	return matches;
}

/** Counts search matches per category ID. */
export function countMatchesByCategory(
	matches: readonly CategorizedSearchMatch[],
): Record<string, number> {
	const counts: Record<string, number> = {};
	for (const match of matches) {
		counts[match.item.categoryId] = (counts[match.item.categoryId] ?? 0) + 1;
	}
	return counts;
}
