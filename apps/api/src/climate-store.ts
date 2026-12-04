import { lookupByPoint, lookupByZip, type ClimateResult, type ClimateTables, type LatLon } from '@sun-and-soil/domain';

/** Where climate lookups come from. In-memory now; the Postgres tables replace it in checkpoint 8. */
export interface ClimateStore {
  ready: boolean;
  byZip(zip: string): Promise<ClimateResult | null>;
  byPoint(point: LatLon): Promise<ClimateResult | null>;
}

export function memoryClimateStore(tables: ClimateTables): ClimateStore {
  return {
    ready: true,
    byZip: async (zip) => lookupByZip(zip, tables),
    byPoint: async (point) => lookupByPoint(point, tables),
  };
}

/** Used until the climate files are loaded: every lookup answers 503. */
export const notLoadedClimateStore: ClimateStore = {
  ready: false,
  byZip: async () => null,
  byPoint: async () => null,
};
