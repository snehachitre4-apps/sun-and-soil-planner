import type { FastifyInstance } from 'fastify';
import {
  checkCapacity,
  checkNeighbours,
  planLayout,
  seasonSunHours,
  supportTips,
  validateShadeObject,
  type Planting,
  type ShadeObject,
  type SpacingStyle,
} from '@sun-and-soil/domain';
import type { ReferenceData } from '../reference-data.js';

interface BedCheckBody {
  bed: { lengthIn: number; widthIn: number; headingDeg: number };
  style?: SpacingStyle;
  location?: { lat: number; lon: number };
  year?: number;
  shades?: ShadeObject[];
  plantings: { cropId: string; quantity: number; trellised?: boolean }[];
}

const shadeSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['label', 'azimuthFromDeg', 'azimuthToDeg', 'heightFt', 'distanceFt'],
  properties: {
    label: { type: 'string', minLength: 1, maxLength: 40 },
    azimuthFromDeg: { type: 'integer', minimum: 0, maximum: 359 },
    azimuthToDeg: { type: 'integer', minimum: 0, maximum: 359 },
    heightFt: { type: 'number', minimum: 0.1, maximum: 9999.9 },
    distanceFt: { type: 'number', minimum: 0.1, maximum: 9999.9 },
  },
} as const;

const bodySchema = {
  type: 'object',
  additionalProperties: false,
  required: ['bed', 'plantings'],
  properties: {
    bed: {
      type: 'object',
      additionalProperties: false,
      required: ['lengthIn', 'widthIn', 'headingDeg'],
      properties: {
        lengthIn: { type: 'number', minimum: 12, maximum: 1200 },
        widthIn: { type: 'number', minimum: 12, maximum: 1200 },
        headingDeg: { type: 'number', minimum: 0, maximum: 359 },
      },
    },
    style: { type: 'string', enum: ['block', 'rows'] },
    location: {
      type: 'object',
      additionalProperties: false,
      required: ['lat', 'lon'],
      properties: {
        lat: { type: 'number', minimum: -90, maximum: 90 },
        lon: { type: 'number', minimum: -180, maximum: 180 },
      },
    },
    year: { type: 'integer', minimum: 2000, maximum: 2100 },
    shades: { type: 'array', maxItems: 20, items: shadeSchema },
    plantings: {
      type: 'array',
      maxItems: 60,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['cropId', 'quantity'],
        properties: {
          cropId: { type: 'string', minLength: 1, maxLength: 60 },
          quantity: { type: 'integer', minimum: 1, maximum: 500 },
          trellised: { type: 'boolean' },
        },
      },
    },
  },
} as const;

/**
 * POST /api/beds/check: everything the planner shows for one bed, worked out by the domain rules.
 * Capacity, tall-north layout, companion warnings and support tips always; season sun hours when
 * a location is given. Nothing is saved.
 */
export function bedCheckRoutes(app: FastifyInstance, data: ReferenceData): void {
  app.post<{ Body: BedCheckBody }>('/api/beds/check', { schema: { body: bodySchema } }, async (req, reply) => {
    const { bed, style = 'block', location, shades = [], plantings: requested } = req.body;

    const unknown = requested.filter((p) => !data.cropById.has(p.cropId)).map((p) => p.cropId);
    if (unknown.length) return reply.code(400).send({ error: `Unknown crop: ${unknown.join(', ')}` });
    const shadeErrors = shades.flatMap(validateShadeObject);
    if (shadeErrors.length) return reply.code(400).send({ error: shadeErrors.join('; ') });

    const plantings: Planting[] = requested.map((p) => ({
      crop: data.cropById.get(p.cropId)!,
      quantity: p.quantity,
      trellised: p.trellised ?? false,
    }));
    const size = { lengthIn: bed.lengthIn, widthIn: bed.widthIn };
    const year = req.body.year ?? new Date().getFullYear();

    return {
      capacity: checkCapacity(size, plantings, style),
      layout: planLayout(
        bed.headingDeg,
        plantings.map((p) => ({ cropId: p.crop.id, height: p.crop.height.class, trellised: p.trellised })),
      ),
      neighbours: checkNeighbours(
        plantings.map((p) => p.crop.id),
        data.companions.pairs,
      ),
      tips: supportTips(size, plantings, style),
      sun: location ? seasonSunHours(year, location.lat, location.lon, shades) : null,
    };
  });
}
