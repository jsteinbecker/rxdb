import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

/** `/settings` has no page of its own; it opens the first section. */
export const load: PageServerLoad = () => redirect(307, '/settings/general');
