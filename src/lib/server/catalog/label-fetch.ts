/**
 * A label's sections, fetched when a page needs them instead of stored: the
 * openFDA label by set id for each section's text, and the DailyMed SPL for
 * its structured blocks and unclassified sections.
 *
 * @module
 */
import { labelSectionBlocks, unclassifiedSections } from '../../labels/spl-sections';
import { DAILYMED_DOCUMENT } from '../providers/dailymed';
import { fdaUrl, OPENFDA_LABEL } from '../providers/openfda';
import { currentFdaKey, getJson, getText } from '../providers/transport';
import { labelSections } from './enrich-packages';

export type LabelSection = ReturnType<typeof labelSections>[number];

/**
 * The sections of the label with openFDA set id `setId`, blocks read from the
 * SPL `xmlSetId` (the document the package was interpreted from, usually the
 * same set). Null when neither source answers, so the caller can retry later.
 */
export async function fetchLabelSections(
	setId: string,
	xmlSetId: string | null = setId
): Promise<LabelSection[] | null> {
	const [label, xml] = await Promise.all([
		getJson(fdaUrl(OPENFDA_LABEL, `set_id:"${setId}"`, currentFdaKey()), true)
			.then(
				(payload) =>
					(payload as { results?: Record<string, unknown>[] } | null)?.results?.find(
						(row) => row.set_id === setId
					) ?? null
			)
			.catch(() => null),
		xmlSetId
			? getText(`${DAILYMED_DOCUMENT}/${encodeURIComponent(xmlSetId)}.xml`).catch(() => null)
			: Promise.resolve(null)
	]);
	if (!label && !xml) return null;
	return labelSections(
		label ?? {},
		xml ? labelSectionBlocks(xml) : {},
		xml ? unclassifiedSections(xml) : []
	);
}
