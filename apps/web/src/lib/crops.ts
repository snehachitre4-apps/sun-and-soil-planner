import type { CompanionFile, CompanionPlantFile, CropFile, PlantingTimeFile } from '@sun-and-soil/domain';

/** Fetches one reference file from our API once, and lets a failed fetch be tried again. */
function once<T>(url: string): () => Promise<T> {
  let cached: Promise<T> | null = null;
  return () => {
    cached ??= fetch(url).then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json() as Promise<T>;
    });
    cached.catch(() => (cached = null));
    return cached;
  };
}

/** The cited crop list (data/crops.json, K-State MF315 and the other guides). */
export const loadCrops = once<CropFile>('/api/crops');
/** Cited vegetable pairs that grow well together or should be kept apart (data/companions.json). */
export const loadCompanions = once<CompanionFile>('/api/companions');
/** Cited herbs and flowers to grow beside vegetables (data/companion-plants.json). */
export const loadCompanionPlants = once<CompanionPlantFile>('/api/companion-plants');
/** Cited planting times from the last frost, hardening off and thinning (data/planting-times.json). */
export const loadPlantingTimes = once<PlantingTimeFile>('/api/planting-times');
