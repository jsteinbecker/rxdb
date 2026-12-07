import type { PrismaClient } from '../../generated/client';

/**
 * Readable URL keys. Formulary items, dosable components and compounds keep UUID
 * primary keys (every foreign key points at them), and carry a unique `slug` per scope
 * that routes and links use instead: `rxcui-308182`, `Ampicillin-IV`, `amp-1-g-50-ml`.
 * The database fills the slug on insert (migration 20261207120000_readable_keys).
 *
 * Each resolver accepts either form, so old UUID links keep working; the page loads
 * redirect a UUID to the slug URL.
 */
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type ResolvedKey = { id: string; slug: string };

const where = (scopeId: string, key: string) =>
	UUID.test(key) ? { scopeId, OR: [{ slug: key }, { id: key }] } : { scopeId, slug: key };

/** A formulary item by slug or id. A retired item's slug ends "-retired-<id>". */
export const resolveFormularyItem = (
	db: PrismaClient,
	scopeId: string,
	key: string
): Promise<ResolvedKey | null> =>
	db.formularyItem.findFirst({ where: where(scopeId, key), select: { id: true, slug: true } });

/** A dosable component (drug + route) by slug ("Ampicillin-IV", any case) or id. */
export const resolveDosable = (
	db: PrismaClient,
	scopeId: string,
	key: string
): Promise<ResolvedKey | null> =>
	db.dosableComponent.findFirst({
		where: UUID.test(key)
			? where(scopeId, key)
			: { scopeId, slug: { equals: key, mode: 'insensitive' } },
		select: { id: true, slug: true }
	});

/** A compound formula by slug or id. */
export const resolveCompound = (
	db: PrismaClient,
	scopeId: string,
	key: string
): Promise<ResolvedKey | null> =>
	db.compoundFormula.findFirst({ where: where(scopeId, key), select: { id: true, slug: true } });
