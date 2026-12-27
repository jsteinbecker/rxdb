import { VOLUME_UNIT, type Role } from './compound-builder';
import { formatRational, type Rational } from '../medication/rational';

/**
 * How a compound's name is built from its components. Templates use `{token}`
 * placeholders; a token written `*{token}` is optional: while it is empty it is
 * blanked along with the text joining it to the token before it, so
 * "{actives} in *{diluents}" reads "vancomycin" until a diluent is added.
 * (Older `[ in {diluents}]` sections are converted on load and still filled.)
 */
export type CompoundNaming = {
  /** Whole name. Tokens: {actives}, {diluents}, {total}. */
  template: string;
  /** One active ingredient. Tokens: {ingredient}, {dose}, {conc}, {volume}. */
  active: string;
  /** One diluent. Same tokens as `active`. */
  diluent: string;
  /** Between components of the same role. */
  joiner: string;
  letterCase: NameCase;
  /** Used while the compound has no components. */
  untitled: string;
  /** Between the ingredients of one combination product ("piperacillin-tazobactam"). */
  comboJoiner: string;
  /** "40 mg" or "40mg". */
  unitSpacing: UnitSpacing;
  /** Units keep their standard case ("mg/mL") under UPPER or lower case, or follow it. */
  unitCase: UnitCase;
  /** A diluent's {volume}: the volume added, or the compound's final volume when known. */
  volumeSource: VolumeSource;
  gramLabel: GramLabel;
  microgramLabel: MicrogramLabel;
  /** Common diluents by name, or by their abbreviation (D5W, LR, NS…). */
  diluentStyle: DiluentStyle;
  /** How 0.9% sodium chloride is abbreviated. */
  salineLabel: SalineLabel;
  /** Amounts that aren't whole: 4.5, 4 1/2, or 4½ (a typeset fraction). */
  numberStyle: NumberStyle;
};

export type NumberStyle = 'decimal' | 'mixed' | 'typeset';
export const NUMBER_STYLES: NumberStyle[] = ['decimal', 'mixed', 'typeset'];

export type UnitSpacing = 'space' | 'none';
export type UnitCase = 'standard' | 'follow';
export type VolumeSource = 'added' | 'final';
export type GramLabel = 'g' | 'gm' | 'gram';
export type MicrogramLabel = 'mcg' | 'µg';
export type DiluentStyle = 'name' | 'abbreviation';
export type SalineLabel = 'NS' | '0.9% NaCl' | 'NaCl 0.9%';
export const UNIT_SPACINGS: UnitSpacing[] = ['space', 'none'];
export const UNIT_CASES: UnitCase[] = ['standard', 'follow'];
export const VOLUME_SOURCES: VolumeSource[] = ['added', 'final'];
export const GRAM_LABELS: GramLabel[] = ['g', 'gm', 'gram'];
export const MICROGRAM_LABELS: MicrogramLabel[] = ['mcg', 'µg'];
export const DILUENT_STYLES: DiluentStyle[] = ['name', 'abbreviation'];
export const SALINE_LABELS: SalineLabel[] = ['NS', '0.9% NaCl', 'NaCl 0.9%'];

export type NameCase = 'as-is' | 'upper' | 'lower' | 'title';
export const NAME_CASES: NameCase[] = ['as-is', 'upper', 'lower', 'title'];

export const DEFAULT_NAMING: CompoundNaming = {
  template: '{actives} in *{diluents}',
  active: '{ingredient} *{dose}',
  diluent: '{ingredient} *{volume}',
  joiner: ' / ',
  letterCase: 'as-is',
  untitled: 'New compound',
  comboJoiner: '-',
  unitSpacing: 'space',
  unitCase: 'standard',
  volumeSource: 'added',
  gramLabel: 'g',
  microgramLabel: 'mcg',
  diluentStyle: 'name',
  salineLabel: 'NS',
  numberStyle: 'mixed'
};

/** Every naming field the settings form posts. */
export const NAMING_KEYS = Object.keys(DEFAULT_NAMING) as (keyof CompoundNaming)[];

export const MAX_NAME = 120;

const text = (value: unknown, fallback: string, max = 200) =>
  typeof value === 'string' && value.length <= max ? value : fallback;

/** Rewrite old `[text {token}]` sections (one token, at the end) as `text *{token}`. */
export function migrateSections(template: string): string {
  return template.replace(/\[([^[\]{}]*)\{(\w+)\}\]/g, (_, lead: string, key: string) => `${lead}*{${key}}`);
}

export function parseNaming(value: unknown): CompoundNaming {
  const raw = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const nonBlank = (value: unknown, fallback: string) => {
    const parsed = migrateSections(text(value, fallback));
    return parsed.trim() ? parsed : fallback;
  };
  const pick = <T extends string>(value: unknown, options: T[], fallback: T): T =>
    options.includes(value as T) ? (value as T) : fallback;
  return {
    template: nonBlank(raw.template, DEFAULT_NAMING.template),
    active: nonBlank(raw.active, DEFAULT_NAMING.active),
    diluent: nonBlank(raw.diluent, DEFAULT_NAMING.diluent),
    joiner: text(raw.joiner, DEFAULT_NAMING.joiner, 20),
    letterCase: NAME_CASES.includes(raw.letterCase as NameCase)
      ? (raw.letterCase as NameCase)
      : DEFAULT_NAMING.letterCase,
    untitled: nonBlank(raw.untitled, DEFAULT_NAMING.untitled).trim().slice(0, MAX_NAME),
    comboJoiner: text(raw.comboJoiner, DEFAULT_NAMING.comboJoiner, 20),
    unitSpacing: pick(raw.unitSpacing, UNIT_SPACINGS, DEFAULT_NAMING.unitSpacing),
    unitCase: pick(raw.unitCase, UNIT_CASES, DEFAULT_NAMING.unitCase),
    volumeSource: pick(raw.volumeSource, VOLUME_SOURCES, DEFAULT_NAMING.volumeSource),
    gramLabel: pick(raw.gramLabel, GRAM_LABELS, DEFAULT_NAMING.gramLabel),
    microgramLabel: pick(raw.microgramLabel, MICROGRAM_LABELS, DEFAULT_NAMING.microgramLabel),
    diluentStyle: pick(raw.diluentStyle, DILUENT_STYLES, DEFAULT_NAMING.diluentStyle),
    salineLabel: pick(raw.salineLabel, SALINE_LABELS, DEFAULT_NAMING.salineLabel),
    numberStyle: pick(raw.numberStyle, NUMBER_STYLES, DEFAULT_NAMING.numberStyle)
  };
}

/**
 * Fill `{token}`s. An empty optional `*{token}` is dropped with the text between it and
 * the token before it (or, when it comes first, the text up to the token after it).
 * A legacy `[section]` with any empty token inside is dropped whole.
 */
export function fillTemplate(template: string, values: Record<string, string>): string {
  const isEmpty = (key: string) => !values[key]?.trim();
  const fill = (part: string) => part.replace(/\*?\{(\w+)\}/g, (_, key: string) => values[key] ?? '');
  const sectioned = template.replace(/\[([^[\]]*)\]/g, (_, section: string) =>
    [...section.matchAll(/\{(\w+)\}/g)].some(([, key]) => isEmpty(key)) ? '' : section
  );
  // Alternate literal text and tokens: parts[0] text, then [mark, key, text] triples.
  const parts = sectioned.split(/(\*?)\{(\w+)\}/);
  const texts = [parts[0]];
  const tokens: { optional: boolean; key: string }[] = [];
  for (let i = 1; i < parts.length; i += 3) {
    tokens.push({ optional: parts[i] === '*', key: parts[i + 1] });
    texts.push(parts[i + 2]);
  }
  const keepText = texts.map(() => true);
  const keepToken = tokens.map((token) => !(token.optional && isEmpty(token.key)));
  keepToken.forEach((kept, i) => {
    if (kept) return;
    if (i > 0) keepText[i] = false;
    else if (tokens.length > 1) keepText[1] = false;
  });
  let out = keepText[0] ? texts[0] : '';
  tokens.forEach((token, i) => {
    if (keepToken[i]) out += values[token.key] ?? '';
    if (keepText[i + 1]) out += texts[i + 1];
  });
  return fill(out);
}

export interface NamedComponent {
  role: Role;
  /** Ingredient names of the component's package. */
  ingredients: string[];
  doseUnit: string;
  conc: Rational | null;
  dose: Rational | null;
  volume: Rational | null;
}

// Unit labels and diluent abbreviations are fenced with these while the name is built,
// so letter case can skip them; the fences are removed before the name is returned.
const OPEN = '\uE000';
const CLOSE = '\uE001';
const fenced = (value: string) => `${OPEN}${value}${CLOSE}`;
const FENCE = /\uE000([^\uE001]*)\uE001/;

/** A unit as the naming rules spell it: "g" → "gm", "mcg/mL" → "µg/mL". */
export function unitLabel(unit: string, naming: CompoundNaming): string {
  return unit
    .split('/')
    .map((part) =>
      part === 'g' ? naming.gramLabel : /^(mcg|µg|ug)$/.test(part) ? naming.microgramLabel : part
    )
    .join('/');
}

const VULGAR: Record<string, string> = {
  '1/2': '½', '1/3': '⅓', '2/3': '⅔', '1/4': '¼', '3/4': '¾', '1/5': '⅕', '2/5': '⅖', '3/5': '⅗',
  '4/5': '⅘', '1/6': '⅙', '5/6': '⅚', '1/7': '⅐', '1/8': '⅛', '3/8': '⅜', '5/8': '⅝', '7/8': '⅞',
  '1/9': '⅑', '1/10': '⅒'
};
const SUPER = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const SUB = '₀₁₂₃₄₅₆₇₈₉';
const digits = (value: number, set: string) => String(value).replace(/\d/g, (d) => set[Number(d)]);

/**
 * An amount as the naming rules write numbers: "4.5" (up to 3 decimal places), "4 1/2",
 * or "4½" — a single fraction character where Unicode has one, else ⁿ⁄ₘ digits, so the
 * fraction reads as a fraction wherever the name is shown, in plain text.
 */
export function formatNumber(value: Rational, style: NumberStyle): string {
  if (style === 'mixed' || value.d === 1) return formatRational(value);
  if (style === 'decimal') return String(Number((value.n / value.d).toFixed(3)));
  const sign = value.n < 0 ? '-' : '';
  const n = Math.abs(value.n);
  const whole = Math.floor(n / value.d);
  const rem = n - whole * value.d;
  const fraction = VULGAR[`${rem}/${value.d}`] ?? `${digits(rem, SUPER)}⁄${digits(value.d, SUB)}`;
  return `${sign}${whole || ''}${fraction}`;
}

const amount = (value: Rational | null, unit: string, naming: CompoundNaming) =>
  value
    ? `${formatNumber(value, naming.numberStyle)}${naming.unitSpacing === 'space' ? ' ' : ''}${fenced(unitLabel(unit, naming))}`
    : '';

const percent = (value: number) => `${Number(value.toFixed(3))}%`;

/**
 * The established abbreviation for a common diluent (D5W, LR, SWFI, NS, ½NS), or null.
 * Strength comes from the line's concentration in mg/mL (÷ 10 gives %); dextrose and
 * sodium chloride need it, since "sodium chloride" alone can be 0.9%, 0.45% or 3%.
 */
export function diluentAbbreviation(
  ingredients: string[],
  conc: Rational | null,
  doseUnit: string,
  salineLabel: SalineLabel
): string | null {
  const names = new Set(ingredients.map((name) => name.toLowerCase().trim()));
  const has = (name: string) => names.has(name);
  const pct = conc && conc.d && doseUnit === 'mg' ? conc.n / conc.d / 10 : null;
  if ([...names].every((name) => /^(sterile )?water( for injection)?$/.test(name))) return 'SWFI';
  const lactated = ['sodium chloride', 'sodium lactate', 'potassium chloride', 'calcium chloride'];
  const dextrose = has('dextrose') || has('glucose');
  if (lactated.every(has) && names.size === lactated.length + (dextrose ? 1 : 0))
    return dextrose ? 'D5LR' : 'LR';
  if (pct === null || names.size !== 1) return null;
  if (dextrose) return `D${Number(pct.toFixed(1))}W`;
  if (!has('sodium chloride')) return null;
  if (Math.abs(pct - 0.9) < 1e-6)
    return salineLabel === 'NS' ? 'NS' : salineLabel === '0.9% NaCl' ? '0.9% NaCl' : 'NaCl 0.9%';
  if (Math.abs(pct - 0.45) < 1e-6 && salineLabel === 'NS') return '½NS';
  return salineLabel === 'NaCl 0.9%' ? `NaCl ${percent(pct)}` : `${percent(pct)} NaCl`;
}

function caseText(name: string, letterCase: NameCase) {
  if (letterCase === 'upper') return name.toUpperCase();
  if (letterCase === 'lower') return name.toLowerCase();
  if (letterCase === 'title')
    return name.replace(/\p{L}[\p{L}']*/gu, (word) => word[0].toUpperCase() + word.slice(1).toLowerCase());
  return name;
}

/** Case the text outside fences; fenced units follow it only when `unitCase` is 'follow'. */
function applyCase(name: string, letterCase: NameCase, naming: CompoundNaming) {
  return name
    .split(FENCE)
    .map((part, i) =>
      i % 2 === 0
        ? caseText(part, letterCase)
        : naming.unitCase === 'follow' && letterCase !== 'title'
          ? caseText(part, letterCase)
          : part
    )
    .join('');
}

/** The name the rules give these components, before making it unique. */
export function buildCompoundName(
  components: NamedComponent[],
  naming: CompoundNaming,
  total: Rational | null = null
): string {
  const ingredientText = (component: NamedComponent) => {
    if (component.role === 'diluent' && naming.diluentStyle === 'abbreviation') {
      const short = diluentAbbreviation(component.ingredients, component.conc, component.doseUnit, naming.salineLabel);
      if (short) return fenced(short);
    }
    // Title case reaches ingredient names only, so units stay "mg/mL".
    return component.ingredients
      .map((name) => (naming.letterCase === 'title' ? caseText(name, 'title') : name))
      .join(naming.comboJoiner);
  };
  const part = (role: Role) =>
    components
      .filter((component) => component.role === role && component.ingredients.length)
      .map((component) =>
        fillTemplate(role === 'active' ? naming.active : naming.diluent, {
          ingredient: ingredientText(component),
          dose: role === 'active' ? amount(component.dose, component.doseUnit, naming) : '',
          conc: amount(component.conc, `${component.doseUnit}/${VOLUME_UNIT}`, naming),
          volume: amount(
            role === 'diluent' && naming.volumeSource === 'final' && total ? total : component.volume,
            VOLUME_UNIT,
            naming
          )
        }).trim()
      )
      .filter(Boolean)
      .join(naming.joiner);
  const actives = part('active');
  const diluents = part('diluent');
  if (!actives && !diluents) return naming.untitled;
  const name = fillTemplate(naming.template, {
    actives,
    diluents,
    total: amount(total, VOLUME_UNIT, naming)
  })
    .replace(/\s+/g, ' ')
    .trim();
  const cased = naming.letterCase === 'title' ? name : applyCase(name, naming.letterCase, naming);
  return (cased.replace(new RegExp(FENCE, 'g'), '$1') || naming.untitled).slice(0, MAX_NAME).trim();
}

/** `base`, or `base (2)`, `base (3)`… — the first not in `taken`. */
export function uniqueName(base: string, taken: Set<string>): string {
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) {
    const suffix = ` (${n})`;
    const candidate = base.slice(0, MAX_NAME - suffix.length).trimEnd() + suffix;
    if (!taken.has(candidate)) return candidate;
  }
}
