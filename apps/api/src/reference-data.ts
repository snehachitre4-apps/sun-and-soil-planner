import { readFileSync } from 'node:fs';
import { parseCompanionFile, parseCropFile, type CompanionFile, type Crop, type CropFile } from '@sun-and-soil/domain';

export interface ReferenceData {
  crops: CropFile;
  companions: CompanionFile;
  cropById: ReadonlyMap<string, Crop>;
}

const dataFile = (name: string) => new URL(`../../../data/${name}`, import.meta.url);

/** Reads and validates data/crops.json and data/companions.json. Throws at startup if either is invalid. */
export function loadReferenceData(): ReferenceData {
  const crops = parseCropFile(JSON.parse(readFileSync(dataFile('crops.json'), 'utf8')));
  const cropById = new Map(crops.crops.map((c) => [c.id, c]));
  const companions = parseCompanionFile(
    JSON.parse(readFileSync(dataFile('companions.json'), 'utf8')),
    new Set(cropById.keys()),
  );
  return { crops, companions, cropById };
}
