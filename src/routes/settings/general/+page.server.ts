import { fail } from '@sveltejs/kit';
import { prisma } from '#lib/server/infrastructure/database.ts';
import { defaultScope } from '#lib/server/formulary/membership.ts';
import { parseSettings } from '#lib/formulary/settings.ts';
import type { Actions } from './$types';

export const actions: Actions = {
	/** The formulary's name and general preferences. */
	save: async ({ request }) => {
		const form = await request.formData();
		const name = String(form.get('name') ?? '').trim();
		if (!name) return fail(400, { message: 'The formulary needs a name.' });
		if (name.length > 120) return fail(400, { message: 'Keep the name under 120 characters.' });
		const scope = await defaultScope(prisma);
		const settings = parseSettings({
			...parseSettings(scope.settings),
			confirmRemove: form.get('confirmRemove') === 'on',
			uniformImprintSize: form.get('uniformImprintSize') === 'on'
		});
		await prisma.scope.update({ where: { id: scope.id }, data: { name, settings } });
		return { saved: true };
	}
};
