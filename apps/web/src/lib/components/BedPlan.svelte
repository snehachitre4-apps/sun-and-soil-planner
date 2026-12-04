<script lang="ts" module>
  import type { HeightClass } from '@sun-and-soil/domain';

  export interface PlanCell {
    cropId: string;
    name: string;
    quantity: number;
    trellised: boolean;
    areaSqIn: number;
  }
  export interface PlanBand {
    height: HeightClass;
    cells: PlanCell[];
  }
</script>

<script lang="ts">
  import { bedSizeLabel, type BedOrientation, type BedSize } from '@sun-and-soil/domain';
  import { iconFor } from '#lib/icons.ts';

  /**
   * The bed from above, north at the top. Bands run north to south (tall first), and each crop
   * gets room in proportion to the space its plants need. A dashed line marks a trellis on the north edge.
   */
  let { bed, orientation, bands }: { bed: BedSize; orientation: BedOrientation; bands: PlanBand[] } = $props();

  const W = 340;
  const BOX = 290;
  const TOP = 46;
  /** Every band and crop keeps at least this share, so a small planting still has room for its chip. */
  const MIN_SHARE = 0.16;

  const shares = (values: number[]) => {
    const total = values.reduce((s, v) => s + v, 0) || 1;
    const raw = values.map((v) => Math.max(v / total, MIN_SHARE));
    const sum = raw.reduce((s, v) => s + v, 0);
    return raw.map((v) => v / sum);
  };

  const shape = $derived.by(() => {
    const upright = orientation === 'north-south';
    const across = upright ? bed.widthIn : bed.lengthIn;
    const down = upright ? bed.lengthIn : bed.widthIn;
    const scale = Math.min(BOX / across, BOX / down);
    return { x: (W - across * scale) / 2, y: TOP, w: across * scale, h: down * scale };
  });

  const cells = $derived.by(() => {
    const { x, y, w, h } = shape;
    const bandShares = shares(bands.map((b) => b.cells.reduce((s, c) => s + c.areaSqIn, 0)));
    let top = y;
    return bands.flatMap((band, i) => {
      const bh = h * bandShares[i]!;
      const cellShares = shares(band.cells.map((c) => c.areaSqIn));
      let left = x;
      const out = band.cells.map((c, j) => {
        const cw = w * cellShares[j]!;
        const cell = { ...c, x: left, y: top, w: cw, h: bh };
        left += cw;
        return cell;
      });
      top += bh;
      return out;
    });
  });

  const hasTrellis = $derived(bands.some((b) => b.cells.some((c) => c.trellised)));
  const height = $derived(shape.h + TOP + 30);
  const label = $derived(
    `${bedSizeLabel(bed)} bed seen from above, north at the top. ` +
      bands.map((b) => b.cells.map((c) => `${c.quantity} ${c.name}`).join(', ')).join('; then ')
  );
</script>

<figure>
  <svg viewBox="0 0 {W} {height}" role="img" aria-label={label}>
    <g transform="translate({W - 22} 22)">
      <path d="M0 -14 L6 4 L0 0 L-6 4 Z" class="needle" />
      <text y="18" text-anchor="middle" class="small strong">N</text>
    </g>
    <text x={shape.x} y={TOP - 22} class="small">North side</text>
    <rect x={shape.x} y={shape.y} width={shape.w} height={shape.h} rx="6" class="bed" />
    {#each cells as c (c.cropId)}
      <g>
        <title>{c.name}: {c.quantity}{c.trellised ? ', on a trellis' : ''}</title>
        <rect x={c.x + 2} y={c.y + 2} width={c.w - 4} height={c.h - 4} rx="5" class="cell" />
        {#if c.h >= 44}
          <g transform="translate({c.x + c.w / 2 - 10} {c.y + c.h / 2 - 18}) scale(0.84)">
            <path d={iconFor(c.cropId)} class="icon" />
          </g>
          <text x={c.x + c.w / 2} y={c.y + c.h / 2 + 18} text-anchor="middle" class="count">{c.quantity}</text>
        {:else}
          <g transform="translate({c.x + c.w / 2 - (c.w >= 52 ? 20 : 9)} {c.y + c.h / 2 - 9}) scale(0.75)">
            <path d={iconFor(c.cropId)} class="icon" />
          </g>
          {#if c.w >= 52}
            <text x={c.x + c.w / 2 + 12} y={c.y + c.h / 2 + 5} text-anchor="middle" class="count">{c.quantity}</text>
          {/if}
        {/if}
      </g>
    {/each}
    {#if hasTrellis}
      <line x1={shape.x} y1={shape.y - 5} x2={shape.x + shape.w} y2={shape.y - 5} class="trellis" />
      <text x={shape.x + shape.w / 2} y={TOP - 22} text-anchor="middle" class="small trellis-label">Trellis</text>
    {/if}
    <text x={shape.x} y={shape.y + shape.h + 20} class="small">South side · {bedSizeLabel(bed)}</text>
  </svg>
</figure>

<style>
  figure {
    margin: 0;
  }
  svg {
    display: block;
    width: 100%;
    max-width: 520px;
    height: auto;
    margin: 0 auto;
  }
  .bed {
    fill: var(--soil);
    stroke: var(--line);
    stroke-width: 2;
  }
  .cell {
    fill: var(--surface);
    stroke: var(--line);
    stroke-width: 1;
  }
  .icon {
    fill: none;
    stroke: var(--accent);
    stroke-width: 1.8;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .count {
    font-family: var(--font-body);
    font-size: 14px;
    font-weight: 700;
    fill: var(--text);
  }
  .needle {
    fill: var(--accent);
  }
  .small {
    font-family: var(--font-body);
    font-size: 13px;
    fill: var(--muted);
  }
  .strong {
    font-weight: 700;
  }
  .trellis {
    stroke: var(--accent-2);
    stroke-width: 3;
    stroke-dasharray: 8 6;
  }
  .trellis-label {
    fill: var(--accent-2);
    font-weight: 600;
  }
</style>
