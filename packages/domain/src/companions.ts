import type { Source } from './crops.ts';

export type CompanionRelation = 'good' | 'avoid';
/** "research": the guide cites studies or intercropping practice. "guidance": traditional advice. */
export type Evidence = 'research' | 'guidance';

export interface CompanionPair {
  a: string;
  b: string;
  relation: CompanionRelation;
  reason: string;
  evidence: Evidence;
  source: string;
}

export interface CompanionFile {
  sources: Record<string, Source>;
  pairs: CompanionPair[];
}

export interface NeighbourReport {
  good: CompanionPair[];
  avoid: CompanionPair[];
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Validates companions.json against the known crop ids, or throws listing every problem. */
export function parseCompanionFile(input: unknown, cropIds: ReadonlySet<string>): CompanionFile {
  if (!isRecord(input) || !isRecord(input.sources) || !Array.isArray(input.pairs))
    throw new Error('companion file must have a "sources" object and a "pairs" array');

  const sources = new Set(Object.keys(input.sources));
  const seen = new Set<string>();
  const errors: string[] = [];

  input.pairs.forEach((pair: unknown, i) => {
    const at = `pair ${i + 1}`;
    if (!isRecord(pair)) return void errors.push(`${at}: must be an object`);
    const { a, b, relation, reason, evidence, source } = pair;
    if (typeof a !== 'string' || !cropIds.has(a)) errors.push(`${at}: unknown crop "${String(a)}"`);
    if (typeof b !== 'string' || !cropIds.has(b)) errors.push(`${at}: unknown crop "${String(b)}"`);
    if (typeof a === 'string' && typeof b === 'string') {
      if (a >= b) errors.push(`${at}: list the crops in order (a before b) and never a crop with itself`);
      if (seen.has(`${a}|${b}`)) errors.push(`${at}: ${a} + ${b} is listed twice`);
      seen.add(`${a}|${b}`);
    }
    if (relation !== 'good' && relation !== 'avoid') errors.push(`${at}: relation must be good or avoid`);
    if (evidence !== 'research' && evidence !== 'guidance') errors.push(`${at}: evidence must be research or guidance`);
    if (typeof reason !== 'string' || reason.trim().length < 10) errors.push(`${at}: needs a reason`);
    if (typeof source !== 'string' || !sources.has(source)) errors.push(`${at}: source "${String(source)}" is not listed`);
  });

  if (errors.length > 0) throw new Error(`Invalid companion file:\n- ${errors.join('\n- ')}`);
  return input as unknown as CompanionFile;
}

/**
 * Finds the cited good and avoid pairs among the crops planted in one bed.
 * Beds are small, so every crop in a bed counts as a neighbour of every other.
 */
export function checkNeighbours(cropIdsInBed: readonly string[], pairs: readonly CompanionPair[]): NeighbourReport {
  const inBed = new Set(cropIdsInBed);
  const found = pairs.filter((p) => inBed.has(p.a) && inBed.has(p.b));
  return {
    good: found.filter((p) => p.relation === 'good'),
    avoid: found.filter((p) => p.relation === 'avoid')
  };
}
