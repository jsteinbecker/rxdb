/**
 * Measured imprint layouts, kept in memory.
 *
 * Measuring a label photo means a DailyMed fetch, a decode and a few dozen OCR
 * calls — a second or two — so it is done once per photo per server process and
 * kept in memory (not the database). Page loads only read; a photo nobody has
 * measured yet is queued in the background and appears on a later load.
 *
 * @module
 */
import { loggedFetch } from '../infrastructure/log';
import sharp from 'sharp';
import { guessIln } from '../../imprints/spl-to-iln';
import { toSplAppearance } from '../../imprints/iln-render';
import {
	MIN_LAYOUT_CONFIDENCE,
	PILL_IMAGE_ANALYZER_VERSION,
	pillImageKey,
	pillPhotoUrl,
	LOCAL_SET_ID,
	type PillImageLayout,
	type PillPhotoRef
} from '../../imprints/pill-image-layout';
import type { PillAppearance } from '../../labels/spl-characteristics';
import { analyzePillImage } from './pill-image-analyze';
import { readLocalPhoto } from './local-pill-photos';
import { tesseractAvailable, tesseractReader } from './pill-image-ocr';

type LayoutRow = {
	imprint: string;
	analyzerVersion: number;
	status: string;
	layout: PillImageLayout | null;
};
/** Outcomes so far, by `pillImageKey`. */
const measured = new Map<string, LayoutRow>();

/** A photo to measure, and what the label says should be in it. */
export interface PillImageTarget {
	setId: string;
	image: string;
	imprint: string;
	shape: string | null;
	capsule: boolean;
}

/** Photos are measured at this size: plenty for imprint boxes, quick to scan. */
const MEASURE_PX = 640;

/** The label's own photo of an appearance, when the snapshot names one. */
export const labelPhoto = (
	setId: string | null | undefined,
	appearance: PillAppearance
): PillPhotoRef | null => (setId && appearance.image ? { setId, image: appearance.image } : null);

/** The target for an appearance's photo, when there is a photo and an imprint to find in it. */
export function pillImageTarget(
	photo: PillPhotoRef | null,
	appearance: PillAppearance,
	doseForm: string | null
): PillImageTarget | null {
	if (!photo || !appearance.imprint) return null;
	return {
		setId: photo.setId,
		image: photo.image,
		imprint: appearance.imprint,
		shape: appearance.shape,
		capsule: guessIln(toSplAppearance(appearance, doseForm)).form === 'capsule'
	};
}

/**
 * Stored layouts worth drawing, by `pillImageKey`: measured by the current
 * analyzer, against the imprint the label states now, and confident enough to
 * beat the notation's guess.
 */
export function loadPillImageLayouts(targets: PillImageTarget[]): Map<string, PillImageLayout> {
	const out = new Map<string, PillImageLayout>();
	for (const t of targets) {
		const key = pillImageKey(t.setId, t.image);
		const row = measured.get(key);
		if (
			!row?.layout ||
			row.status !== 'measured' ||
			row.analyzerVersion !== PILL_IMAGE_ANALYZER_VERSION ||
			row.imprint !== t.imprint
		)
			continue;
		if (row.layout.confidence >= MIN_LAYOUT_CONFIDENCE) out.set(key, row.layout);
	}
	return out;
}

/** Targets with no current outcome: never measured, an older analyzer, or a changed imprint. */
export function unmeasured(targets: PillImageTarget[]): PillImageTarget[] {
	return targets.filter((t) => {
		const row = measured.get(pillImageKey(t.setId, t.image));
		return !row || row.analyzerVersion !== PILL_IMAGE_ANALYZER_VERSION || row.imprint !== t.imprint;
	});
}

/** Fetch, decode and measure one photo, and remember the outcome whatever it is. */
export async function measurePillImage(target: PillImageTarget): Promise<PillImageLayout | null> {
	let status = 'failed';
	let layout: PillImageLayout | null = null;
	try {
		const bytes =
			target.setId === LOCAL_SET_ID ? await readLocalPhoto(target.image) : await download(target);
		const { data, info } = await sharp(bytes)
			.removeAlpha()
			.resize({ width: MEASURE_PX, height: MEASURE_PX, fit: 'inside', withoutEnlargement: true })
			.raw()
			.toBuffer({ resolveWithObject: true });
		layout = await analyzePillImage(
			{ width: info.width, height: info.height, data: new Uint8Array(data) },
			target.imprint,
			{
				shape: target.shape,
				capsule: target.capsule,
				read: (await tesseractAvailable()) ? tesseractReader : undefined
			}
		);
		status = layout ? 'measured' : 'no-pill';
	} catch (caught) {
		console.warn('pill image measurement failed', target.setId, target.image, caught);
	}
	measured.set(pillImageKey(target.setId, target.image), {
		imprint: target.imprint,
		analyzerVersion: PILL_IMAGE_ANALYZER_VERSION,
		status,
		layout
	});
	return layout;
}

async function download(photo: PillPhotoRef): Promise<Buffer> {
	const response = await loggedFetch(pillPhotoUrl(photo));
	if (!response.ok)
		throw new Error(`${new URL(pillPhotoUrl(photo)).host} answered ${response.status}`);
	return Buffer.from(await response.arrayBuffer());
}

// ── Background queue ─────────────────────────────────────────────────────────

const queued = new Set<string>();
const pending: PillImageTarget[] = [];
let running = false;

/**
 * Measure photos after the response has gone, one at a time: a page load must
 * never wait on DailyMed or tesseract, and a formulary page can name dozens
 * of photos at once.
 */
export function queuePillImages(targets: PillImageTarget[]): void {
	for (const target of targets) {
		const key = pillImageKey(target.setId, target.image);
		if (queued.has(key)) continue;
		queued.add(key);
		pending.push(target);
	}
	if (running) return;
	running = true;
	void (async () => {
		while (pending.length) {
			const target = pending.shift()!;
			try {
				await measurePillImage(target);
			} catch (caught) {
				console.warn('pill image measurement failed', target.setId, target.image, caught);
			}
			queued.delete(pillImageKey(target.setId, target.image));
		}
		running = false;
	})();
}
