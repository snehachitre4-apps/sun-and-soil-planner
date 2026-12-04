import type { Source } from './crops.ts';

/**
 * Herbs and flowers grown beside vegetables (data/companion-plants.json).
 * "research": the guide describes studies. "guidance": traditional advice with no study.
 * "no-effect": the guide says studies found it does not work, so the app warns instead of suggesting it.
 */
export type HelperEvidence = 'research' | 'guidance' | 'no-effect';

export interface HelperSpacing {
  /** "French" or "African" when types differ. */
  label?: string;
  minIn: number;
  maxIn: number;
  source: string;
  /** "half-height": no spacing given, so Illinois Extension's half-of-mature-height rule is used. */
  rule?: 'half-height';
}

export interface HelperPlant {
  id: string;
  name: string;
  kind: 'herb' | 'flower';
  /** Empty when no source gives a spacing. */
  spacing: HelperSpacing[];
}

export interface HelperEffect {
  plant: string;
  /** Vegetable ids, or "any" for the whole garden. */
  crops: string[] | 'any';
  effect: string;
  evidence: HelperEvidence;
  source: string;
  quote?: string;
}

export interface CompanionPlantFile {
  sources: Record<string, Source>;
  plants: HelperPlant[];
  effects: HelperEffect[];
  cautions: { text: string; source: string }[];
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const EVIDENCE: readonly string[] = ['research', 'guidance', 'no-effect'];

/** Validates companion-plants.json against the known crop ids, or throws listing every problem. */
export function parseCompanionPlantFile(input: unknown, cropIds: ReadonlySet<string>): CompanionPlantFile {
  if (!isRecord(input) || !isRecord(input.sources) || !Array.isArray(input.plants) || !Array.isArray(input.effects) || !Array.isArray(input.cautions))
    throw new Error('companion plant file needs "sources", "plants", "effects" and "cautions"');

  const sources = new Set(Object.keys(input.sources));
  const plantIds = new Set<string>();
  const errors: string[] = [];
  const sourced = (at: string, s: unknown) => {
    if (typeof s !== 'string' || !sources.has(s)) errors.push(`${at}: source "${String(s)}" is not listed`);
  };

  input.plants.forEach((p: unknown, i) => {
    const at = `plant ${i + 1}`;
    if (!isRecord(p) || typeof p.id !== 'string' || typeof p.name !== 'string') return void errors.push(`${at}: needs an id and a name`);
    if (plantIds.has(p.id) || cropIds.has(p.id)) errors.push(`${at}: id "${p.id}" is already used`);
    plantIds.add(p.id);
    if (p.kind !== 'herb' && p.kind !== 'flower') errors.push(`${at}: kind must be herb or flower`);
    if (!Array.isArray(p.spacing)) return void errors.push(`${at}: spacing must be a list (empty when no source gives one)`);
    p.spacing.forEach((s: unknown) => {
      if (!isRecord(s) || typeof s.minIn !== 'number' || typeof s.maxIn !== 'number' || s.minIn <= 0 || s.maxIn < s.minIn)
        return void errors.push(`${at}: spacing needs minIn <= maxIn, both above 0`);
      sourced(`${at} spacing`, s.source);
      if (s.rule !== undefined && s.rule !== 'half-height') errors.push(`${at}: unknown spacing rule "${String(s.rule)}"`);
    });
  });

  input.effects.forEach((e: unknown, i) => {
    const at = `effect ${i + 1}`;
    if (!isRecord(e)) return void errors.push(`${at}: must be an object`);
    if (typeof e.plant !== 'string' || !plantIds.has(e.plant)) errors.push(`${at}: unknown plant "${String(e.plant)}"`);
    if (e.crops !== 'any') {
      if (!Array.isArray(e.crops) || e.crops.length === 0) errors.push(`${at}: crops must be "any" or a list of crop ids`);
      else for (const c of e.crops) if (!cropIds.has(c)) errors.push(`${at}: unknown crop "${String(c)}"`);
    }
    if (typeof e.effect !== 'string' || e.effect.trim().length < 8) errors.push(`${at}: needs an effect in plain words`);
    if (!EVIDENCE.includes(e.evidence as string)) errors.push(`${at}: evidence must be ${EVIDENCE.join(', ')}`);
    sourced(at, e.source);
  });

  input.cautions.forEach((c: unknown, i) => {
    if (!isRecord(c) || typeof c.text !== 'string') errors.push(`caution ${i + 1}: needs text`);
    else sourced(`caution ${i + 1}`, c.source);
  });

  if (errors.length > 0) throw new Error(`Invalid companion plant file:\n- ${errors.join('\n- ')}`);
  return input as unknown as CompanionPlantFile;
}

export interface HelperSuggestion {
  plant: HelperPlant;
  /** Effects on crops in this bed, research first. */
  forYourCrops: HelperEffect[];
  /** Effects for any garden. */
  general: HelperEffect[];
  researchCount: number;
}

export interface HelperReport {
  /** Plants with a cited benefit for a crop in this bed: most research first, then by name. */
  suggested: HelperSuggestion[];
  /** Plants with only general, whole-garden benefits. */
  general: HelperSuggestion[];
  /** Common advice for crops in this bed that studies say does not work. */
  doesNotWork: HelperEffect[];
}

const rank = (e: HelperEffect) => (e.evidence === 'research' ? 0 : 1);

/** Which herbs and flowers have a cited benefit for the crops in one bed, and which popular tips do not work. */
export function suggestHelpers(file: CompanionPlantFile, cropIdsInBed: readonly string[]): HelperReport {
  const inBed = new Set(cropIdsInBed);
  const forBed = (e: HelperEffect) => e.crops !== 'any' && e.crops.some((c) => inBed.has(c));

  const all = file.plants.map((plant): HelperSuggestion => {
    const mine = file.effects.filter((e) => e.plant === plant.id && e.evidence !== 'no-effect');
    const forYourCrops = mine.filter(forBed).sort((a, b) => rank(a) - rank(b));
    return {
      plant,
      forYourCrops,
      general: mine.filter((e) => e.crops === 'any'),
      researchCount: forYourCrops.filter((e) => e.evidence === 'research').length
    };
  });

  return {
    suggested: all
      .filter((s) => s.forYourCrops.length > 0)
      .sort((a, b) => b.researchCount - a.researchCount || b.forYourCrops.length - a.forYourCrops.length || a.plant.name.localeCompare(b.plant.name)),
    general: all.filter((s) => s.forYourCrops.length === 0 && s.general.length > 0),
    doesNotWork: file.effects.filter((e) => e.evidence === 'no-effect' && forBed(e))
  };
}

// ---------- growing a helper in the bed ----------

/** Helper plants in a bed use ids like "helper-basil", so they never clash with crop ids. */
export const HELPER_PREFIX = 'helper-';
export const isHelperId = (id: string) => id.startsWith(HELPER_PREFIX);

export interface HelperCrop {
  id: string;
  name: string;
  spacingInRowIn: { min: number; max: number };
  spacingBetweenRowsIn: { min: number; max: number };
  /** True when the spacing came from the user, not a guide. */
  yourNumbers: boolean;
}

/**
 * A herb or flower as something the space math can use: the first cited spacing (French marigold
 * before African), or the user's own spacing when no guide gives one. Null when neither exists.
 */
export function helperCrop(plant: HelperPlant, yourSpacingIn?: number): HelperCrop | null {
  const cited = plant.spacing[0];
  const range = cited
    ? { min: cited.minIn, max: cited.maxIn }
    : yourSpacingIn !== undefined && Number.isFinite(yourSpacingIn) && yourSpacingIn >= 1 && yourSpacingIn <= 60
      ? { min: yourSpacingIn, max: yourSpacingIn }
      : null;
  if (!range) return null;
  return { id: HELPER_PREFIX + plant.id, name: plant.name, spacingInRowIn: range, spacingBetweenRowsIn: range, yourNumbers: !cited };
}

/** The crops in this bed that a helper has a cited benefit for (never a "does not work" one). */
export function helperTargets(file: CompanionPlantFile, plantId: string, cropIdsInBed: readonly string[]): string[] {
  const helps = new Set(
    file.effects.filter((e) => e.plant === plantId && e.evidence !== 'no-effect' && e.crops !== 'any').flatMap((e) => e.crops as string[])
  );
  return cropIdsInBed.filter((c) => helps.has(c));
}
