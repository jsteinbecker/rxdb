/**
 * Breadcrumb labels that pages supply from their load data.
 *
 * The toolbar builds its crumbs from the URL, so a record's crumb would read as its
 * slug or code ("Ampicillin-IV", "00409-4888-02"). A page whose last path segment names a
 * record returns `breadcrumb: breadcrumb(name)` from its `load`, and `AppToolbar` shows
 * that name in its place. It falls back to the segment only when the page sends none.
 *
 * @module
 */

/** The current page's crumb, as `AppToolbar` reads it from `page.data.breadcrumb`. */
export interface Breadcrumb {
	/** The record's human name: its display name, title or label. */
	label: string;
	/**
	 * Show the label's strengths by the formulary's strength display rules, with this item's own
	 * style if it has one (as the page's heading does). Leave unset for a name that is already
	 * styled, such as a formulary item's display name.
	 */
	strengthStyle?: string | null;
	/** Whether `strengthStyle` applies; set by `breadcrumb()` when the option is given. */
	styled?: boolean;
}

/**
 * The crumb for a record page, or `undefined` when no name is known (the toolbar then
 * shows the URL segment).
 */
export function breadcrumb(
	/** The record's name; blank or missing falls back to the URL segment. */
	label: string | null | undefined,
	options: { strengthStyle?: string | null } = {}
): Breadcrumb | undefined {
	const text = label?.trim();
	if (!text) return undefined;
	return 'strengthStyle' in options
		? { label: text, strengthStyle: options.strengthStyle ?? null, styled: true }
		: { label: text };
}
