/**
 * The settings sections, in sidebar order, grouped as `SettingsNav` shows them.
 *
 * @module
 */
export interface SettingsSectionLink {
	/** URL segment under `/settings`, e.g. `"general"`. */
	slug: string;
	/** Sidebar label and page title. */
	label: string;
	/** One line under the label in the sidebar, and under the page title. */
	summary: string;
	/** SVG path data, 24×24 viewBox, stroked. */
	icon: string;
}

export const SETTINGS_GROUPS: { title: string; sections: SettingsSectionLink[] }[] = [
	{
		title: 'Formulary',
		sections: [
			{
				slug: 'general',
				label: 'General',
				summary: 'Name and everyday behaviour',
				icon: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z'
			},
			{
				slug: 'display',
				label: 'Tree display',
				summary: 'How the formulary tree opens',
				icon: 'M3 6h18M7 12h14M11 18h10'
			},
			{
				slug: 'views',
				label: 'Views',
				summary: 'Saved ways to group the formulary',
				icon: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z'
			},
			{
				slug: 'masks',
				label: 'Import masks',
				summary: 'Packages kept out on load',
				icon: 'M3 4h18l-7 8v6l-4 2v-8z'
			}
		]
	},
	{
		title: 'Naming & display',
		sections: [
			{
				slug: 'equivalence',
				label: 'Equivalence groups',
				summary: 'Values that read as one',
				icon: 'M8 7h12M8 12h12M8 17h12M4 7h.01M4 12h.01M4 17h.01'
			},
			{
				slug: 'strength',
				label: 'Strength display',
				summary: 'Percent and ratio strengths',
				icon: 'M19 5 5 19M6.5 9a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM17.5 20a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z'
			},
			{
				slug: 'naming',
				label: 'Compound naming',
				summary: 'How compounds are named',
				icon: 'M4 7V4h16v3M9 20h6M12 4v16'
			}
		]
	},
	{
		title: 'System',
		sections: [
			{
				slug: 'data',
				label: 'Data & storage',
				summary: 'Database size and clearing data',
				icon: 'M12 8c4.4 0 8-1.3 8-3s-3.6-3-8-3-8 1.3-8 3 3.6 3 8 3zM4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3'
			}
		]
	}
];

/** The section a slug names, for page titles. */
export const settingsSection = (slug: string) =>
	SETTINGS_GROUPS.flatMap((group) => group.sections).find((section) => section.slug === slug)!;
