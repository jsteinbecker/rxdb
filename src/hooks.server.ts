import { logger } from '#lib/server/infrastructure/log.ts';
import { prisma } from '#lib/server/infrastructure/database.ts';
import { reconcileFormularyEligibility } from '#lib/server/catalog/entity-store.ts';
import { fdaApiKeysFrom, setFdaApiKeys } from './lib/server/providers/transport';
import * as env from '$app/env/private';

// openFDA requests to rotate through every configured key when one is rate-limited.
setFdaApiKeys(fdaApiKeysFrom(env));

const log = logger('http');

/**
 * Exclusion rules live in code, so a restart is when they can change: recheck every
 * formulary package against its stored evidence in the background.
 */
export const init = () => {
	const eligibility = logger('eligibility');
	reconcileFormularyEligibility(prisma)
		.then(({ checked, excluded }) =>
			eligibility.info(`${checked} formulary packages checked; ${excluded.length} excluded`, {
				excluded
			})
		)
		.catch((error) => eligibility.error('formulary eligibility sweep failed', { error }));
};

/** Logs every incoming request with its response status and duration. */
export const handle = async ({
	event,
	resolve
}: {
	event: { request: Request; url: URL };
	resolve: (event: { request: Request; url: URL }) => Promise<Response>;
}) => {
	const started = performance.now();
	const { method } = event.request;
	const path = event.url.pathname + event.url.search;
	try {
		const response = await resolve(event);
		const ms = Math.round(performance.now() - started);
		const line = `${response.status} ${method} ${path} ${ms}ms`;
		if (response.status >= 500) log.error(line);
		else if (response.status >= 400) log.warn(line);
		else log.info(line);
		return response;
	} catch (caught) {
		log.error(`✗ ${method} ${path} ${Math.round(performance.now() - started)}ms`, {
			error: caught
		});
		throw caught;
	}
};
