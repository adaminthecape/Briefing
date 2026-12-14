import type { ResolvedTheme } from '@core/config/theme.js';

/**
 * Applies a resolved theme palette, typography, border radius, and spacing scale
 * to the document root as CSS custom properties so both Tailwind `@theme inline`
 * tokens and custom CSS variables update live.
 */
export function applyThemeToDocument(theme: ResolvedTheme): void {
	if (typeof document === 'undefined') {
		return;
	}
	const root = document.documentElement;
	root.style.setProperty('--bg', theme.colors.background);
	root.style.setProperty('--code-bg', theme.colors.surface);
	root.style.setProperty('--text', theme.colors.text);
	root.style.setProperty('--text-h', theme.colors.heading);
	root.style.setProperty('--border', theme.colors.border);
	root.style.setProperty('--accent', theme.colors.accent);
	root.style.setProperty('--accent-bg', theme.colors.hover);
	root.style.setProperty('--accent-border', theme.accentBorder);
	root.style.setProperty('--radius-sm', theme.radius.sm);
	root.style.setProperty('--radius-md', theme.radius.md);
	root.style.setProperty('--radius-lg', theme.radius.lg);
	root.style.setProperty('--radius-pill', theme.radius.pill);
	root.style.setProperty('--sans', theme.fontFamily);
	root.style.setProperty('--heading', theme.fontFamily);
	root.style.setProperty('--letter-spacing', theme.letterSpacing);
	root.style.setProperty('--heading-letter-spacing', theme.headingLetterSpacing);
	root.style.setProperty('--font-size-base', theme.fontSize);
	root.style.setProperty('font-size', theme.fontSize);
	root.style.setProperty('--pad', theme.paddingBase);
	root.style.setProperty('--space-xs', theme.spacing.xs);
	root.style.setProperty('--space-sm', theme.spacing.sm);
	root.style.setProperty('--space-md', theme.spacing.md);
	root.style.setProperty('--space-lg', theme.spacing.lg);
	root.style.setProperty('--space-xl', theme.spacing.xl);
	root.style.setProperty('color-scheme', theme.scheme);
}
