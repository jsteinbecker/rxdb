import { prisma } from '#lib/server/infrastructure/database.ts';
import { defaultScope } from '#lib/server/formulary/membership.ts';
import { parseSettings } from '#lib/formulary/settings.ts';
import type { LayoutServerLoad } from './$types';

/** The formulary and its parsed settings, shared by every settings section. */
export const load: LayoutServerLoad = async () => {
	const scope = await defaultScope(prisma);
	return {
		scope: { id: scope.id, name: scope.name },
		settings: parseSettings(scope.settings)
	};
};
