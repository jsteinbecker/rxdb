-- "Display strength as" moves from each formulary item to its dosable component, so one
-- setting covers every similar item. An item's own value stays as an override.
ALTER TABLE "dosable_component" ADD COLUMN "strength_style" TEXT;

-- Lift the style that a strict majority of a dosable's styled live items share.
-- A tie (e.g. one percent, one ratio) lifts nothing and the items keep their own values.
WITH counts AS (
	SELECT dci.dosable_component_id AS dosable_id, fi.strength_style AS style, count(*) AS n
	FROM "dosable_component_item" dci
	JOIN "formulary_item" fi ON fi.id = dci.formulary_item_id
	WHERE dci.retired_at IS NULL AND fi.strength_style IN ('percent', 'ratio', 'stored')
	GROUP BY 1, 2
), ranked AS (
	SELECT dosable_id, style, n, sum(n) OVER (PARTITION BY dosable_id) AS total,
		row_number() OVER (PARTITION BY dosable_id ORDER BY n DESC, style) AS rank
	FROM counts
)
UPDATE "dosable_component" dc SET "strength_style" = r.style
FROM ranked r
WHERE r.dosable_id = dc.id AND r.rank = 1 AND r.n * 2 > r.total AND dc.retired_at IS NULL;

-- An item whose own value now matches every styled dosable it sits under inherits instead.
-- Items that disagree with their dosable keep their value as an override.
UPDATE "formulary_item" fi SET "strength_style" = NULL
WHERE fi.strength_style IS NOT NULL
	AND EXISTS (
		SELECT 1 FROM "dosable_component_item" dci
		JOIN "dosable_component" dc ON dc.id = dci.dosable_component_id
		WHERE dci.formulary_item_id = fi.id AND dci.retired_at IS NULL AND dc.retired_at IS NULL
			AND dc.strength_style IS NOT NULL)
	AND NOT EXISTS (
		SELECT 1 FROM "dosable_component_item" dci
		JOIN "dosable_component" dc ON dc.id = dci.dosable_component_id
		WHERE dci.formulary_item_id = fi.id AND dci.retired_at IS NULL AND dc.retired_at IS NULL
			AND dc.strength_style IS NOT NULL AND dc.strength_style <> fi.strength_style);
