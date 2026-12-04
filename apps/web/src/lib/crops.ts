import type { CropFile } from '@sun-and-soil/domain';

let cached: Promise<CropFile> | null = null;

/** The cited crop list from our API (data/crops.json, K-State MF315 and the other guides). Fetched once. */
export function loadCrops(): Promise<CropFile> {
  cached ??= fetch('/api/crops').then((res) => {
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json() as Promise<CropFile>;
  });
  cached.catch(() => (cached = null)); // let a retry fetch again
  return cached;
}
