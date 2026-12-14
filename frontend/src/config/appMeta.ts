export interface AppMetaConfig {
	/** Display name shown in the sidebar header and page titles. */
	name: string;
	/** Path to the square brand icon used in the sidebar and bottom nav menu button. */
	logoSrc: string;
	/** Accessible alt text for the brand logo. */
	logoAlt: string;
}

/**
 * Central branding configuration for the frontend shell.
 * Update these values when customizing the base app for a new product.
 */
export const APP_META: AppMetaConfig = {
	name: 'Audio Briefing',
	logoSrc: `${import.meta.env.BASE_URL}favicon.svg`,
	logoAlt: 'Audio Briefing logo',
};
