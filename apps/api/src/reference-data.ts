import { readFileSync } from 'node:fs';
import {
  parseCompanionFile,
  parseCompanionPlantFile,
  parseCropFile,
  parsePlantingTimeFile,
  type CompanionFile,
  type CompanionPlantFile,
  type Crop,
  type CropFile,
  type PlantingTimeFile,
} from '@sun-and-soil/domain';

export interface ReferenceData {
  crops: CropFile;
  companions: CompanionFile;
  /** Herbs and flowers grown beside vegetables (data/companion-plants.json). */
  companionPlants: CompanionPlantFile;
  /** When to start, plant out, sow and thin, from the last frost (data/planting-times.json). */
  plantingTimes: PlantingTimeFile;
  cropById: ReadonlyMap<string, Crop>;
}

const dataFile = (name: string) => new URL(`../../../data/${name}`, import.meta.url);

/** Reads and validates the files in data/. Throws at startup if any is invalid. */
export function loadReferenceData(): ReferenceData {
  const crops = parseCropFile(JSON.parse(readFileSync(dataFile('crops.json'), 'utf8')));
  const cropById = new Map(crops.crops.map((c) => [c.id, c]));
  const companions = parseCompanionFile(
    JSON.parse(readFileSync(dataFile('companions.json'), 'utf8')),
    new Set(cropById.keys()),
  );
  const companionPlants = parseCompanionPlantFile(
    JSON.parse(readFileSync(dataFile('companion-plants.json'), 'utf8')),
    new Set(cropById.keys()),
  );
  const plantingTimes = parsePlantingTimeFile(
    JSON.parse(readFileSync(dataFile('planting-times.json'), 'utf8')),
    new Set(cropById.keys()),
  );
  return { crops, companions, companionPlants, plantingTimes, cropById };
}
