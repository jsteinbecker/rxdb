/**
 * Read-modify-write helpers for the default formulary's settings, shared by the
 * `/settings/*` pages' form actions.
 *
 * @module
 */
import { prisma } from '#lib/server/infrastructure/database.ts';
import { defaultScope } from '#lib/server/formulary/membership.ts';
import { parseSettings, type FormularySettings } from '#lib/formulary/settings.ts';

/** Apply `change` to the stored settings, save them, and return `result` for the action. */
export async function updateSettings<T>(
	change: (settings: FormularySettings) => FormularySettings,
	result: T
) {
	const scope = await defaultScope(prisma);
	const settings = parseSettings(change(parseSettings(scope.settings)));
	await prisma.scope.update({ where: { id: scope.id }, data: { settings } });
	return result;
}
