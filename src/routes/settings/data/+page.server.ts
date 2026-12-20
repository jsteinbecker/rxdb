import { fail } from '@sveltejs/kit';
import { prisma } from '#lib/server/infrastructure/database.ts';
import { clearFormulary, defaultScope, loadedItems } from '#lib/server/formulary/membership.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ parent }) => {
	const { scope } = await parent();
	return { itemCount: (await loadedItems(prisma, scope.id)).length };
};

export const actions: Actions = {
	clear: async ({ request }) => {
		const scope = await defaultScope(prisma);
		const typed = String((await request.formData()).get('confirmName') ?? '').trim();
		if (typed !== scope.name)
			return fail(400, {
				section: 'clear',
				message: `Type the formulary name exactly ("${scope.name}") to confirm.`
			});
		return { section: 'clear', cleared: await clearFormulary(prisma, scope.id) };
	}
};
