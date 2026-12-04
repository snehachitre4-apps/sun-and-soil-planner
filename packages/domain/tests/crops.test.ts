import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseCropFile, validateCrop, type Crop } from '../src/index.ts';

const raw = JSON.parse(readFileSync(new URL('../../../data/crops.json', import.meta.url), 'utf8'));
const file = parseCropFile(raw);
const byId = new Map(file.crops.map((c) => [c.id, c]));
const known = new Set(Object.keys(file.sources));

const tomato = byId.get('tomato')!;
const withChange = (change: Partial<Record<keyof Crop, unknown>>) => ({ ...tomato, ...change });

describe('data/crops.json', () => {
  it('is valid and holds at least 40 crops', () => {
    expect(file.crops.length).toBeGreaterThanOrEqual(40);
  });

  it('gives every crop a source with an https link', () => {
    for (const crop of file.crops) {
      expect(crop.source, crop.id).not.toBeNull();
      expect(file.sources[crop.source!]?.url, crop.id).toMatch(/^https:\/\//);
    }
  });

  // Golden values, checked by hand against the printed MF315 table.
  it.each([
    ['tomato', { min: 24, max: 36 }, { min: 36, max: 48 }, 'tender'],
    ['carrots', { min: 1, max: 2 }, { min: 18, max: 18 }, 'half-hardy'],
    ['squash-winter', { min: 48, max: 60 }, { min: 96, max: 96 }, 'very-tender'],
    ['kale', { min: 8, max: 12 }, { min: 36, max: 36 }, 'hardy']
  ])('%s matches MF315', (id, inRow, between, frost) => {
    const crop = byId.get(id)!;
    expect(crop.spacingInRowIn).toEqual(inRow);
    expect(crop.spacingBetweenRowsIn).toEqual(between);
    expect(crop.frostResistance).toBe(frost);
  });
});

describe('validateCrop', () => {
  it('accepts a valid cited crop', () => {
    expect(validateCrop(tomato, known)).toEqual([]);
  });

  it('accepts a custom crop with no source', () => {
    expect(validateCrop(withChange({ id: 'custom-ground-cherry', name: 'Ground cherry', source: null }), known)).toEqual([]);
  });

  it('rejects a cited crop with no source', () => {
    expect(validateCrop(withChange({ source: null }), known).join()).toMatch(/source is required/);
  });

  it('rejects an unknown source key', () => {
    expect(validateCrop(withChange({ source: 'blog' }), known).join()).toMatch(/not in the sources list/);
  });

  it('rejects zero spacing and a min above max', () => {
    const errors = validateCrop(withChange({ spacingInRowIn: { min: 0, max: 0 }, daysToFirstHarvest: { min: 90, max: 60 } }), known);
    expect(errors.join()).toMatch(/spacingInRowIn must stay within/);
    expect(errors.join()).toMatch(/daysToFirstHarvest min 90 is above max 60/);
  });

  it('rejects an unknown frost class and planting method', () => {
    const errors = validateCrop(withChange({ frostResistance: 'cold', plantingMethods: ['cutting'] }), known);
    expect(errors).toHaveLength(2);
  });
});

describe('parseCropFile', () => {
  it('reports duplicate ids', () => {
    const dup = { sources: file.sources, crops: [tomato, tomato] };
    expect(() => parseCropFile(dup)).toThrow(/tomato: duplicate id/);
  });
});
