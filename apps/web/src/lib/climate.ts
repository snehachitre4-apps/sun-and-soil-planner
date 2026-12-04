import type { ClimateResult } from '@sun-and-soil/domain';

export type Lookup =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'found'; result: ClimateResult }
  | { kind: 'problem'; message: string };

/**
 * Asks our own API for the zone and frost dates. The API reads them from our database
 * (USDA zones, Census ZIP centres, NOAA freeze normals); there is no weather service call.
 */
export async function lookUpClimate(query: { zip: string } | { lat: number; lon: number }): Promise<Lookup> {
  const params = new URLSearchParams(
    'zip' in query ? { zip: query.zip } : { lat: query.lat.toFixed(4), lon: query.lon.toFixed(4) }
  );
  let res: Response;
  try {
    res = await fetch(`/api/climate?${params}`);
  } catch {
    return { kind: 'problem', message: 'We could not reach the planner. Check your connection and try again.' };
  }
  if (res.ok) return { kind: 'found', result: (await res.json()) as ClimateResult };
  if (res.status === 404)
    return {
      kind: 'problem',
      message: 'zip' in query ? `We have no data for ZIP ${query.zip}. Check the number, or try a nearby ZIP.` : 'We found no US ZIP near you. Try typing your ZIP instead.'
    };
  if (res.status === 503) return { kind: 'problem', message: 'Zone and frost data is not loaded yet. Run npm run db:load-climate, then try again.' };
  return { kind: 'problem', message: 'Something went wrong looking that up. Please try again.' };
}
