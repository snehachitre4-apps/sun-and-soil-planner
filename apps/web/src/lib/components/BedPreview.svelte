<script lang="ts">
  import { bedAreaSqFt, bedSizeLabel, feetInchesLabel, type BedOrientation, type BedSize } from '@sun-and-soil/domain';

  /** A to-scale sketch of the bed with north at the top, so the user can check size and direction at a glance. */
  let { bed, orientation }: { bed: BedSize | null; orientation: BedOrientation | null } = $props();

  const W = 320;
  const BOX_W = 240;
  const BOX_H = 200;
  /** Room above the bed for the compass and the top measurement. */
  const TOP = 44;

  const shape = $derived.by(() => {
    if (!bed) return null;
    // North-south beds stand upright on the page; east-west (or not chosen yet) lie flat.
    const upright = orientation === 'north-south';
    const across = upright ? bed.widthIn : bed.lengthIn;
    const down = upright ? bed.lengthIn : bed.widthIn;
    const scale = Math.min(BOX_W / across, BOX_H / down);
    const w = across * scale;
    const h = down * scale;
    return { x: (W - w) / 2, y: TOP, w, h, acrossLabel: feetInchesLabel(across), downLabel: feetInchesLabel(down) };
  });

  // The drawing is only as tall as the bed, so a long flat bed leaves no empty band on a phone.
  const height = $derived((shape ? shape.h : 120) + TOP + 12);

  const description = $derived(
    bed
      ? `${bedSizeLabel(bed)} bed${orientation ? `, long side running ${orientation === 'east-west' ? 'east to west' : 'north to south'}` : ''}. North is at the top.`
      : 'No bed size picked yet.'
  );
</script>

<figure>
  <svg viewBox="0 0 {W} {height}" role="img" aria-label={description}>
    <!-- Compass: north is always up. -->
    <g transform="translate({W - 22} 22)">
      <path d="M0 -14 L6 4 L0 0 L-6 4 Z" class="needle" />
      <text y="18" text-anchor="middle" class="compass">N</text>
    </g>
    {#if shape}
      <rect x={shape.x} y={shape.y} width={shape.w} height={shape.h} rx="6" class="bed" />
      <text x={shape.x + shape.w / 2} y={shape.y - 8} text-anchor="middle" class="dim">{shape.acrossLabel}</text>
      <text
        x={shape.x - 8}
        y={shape.y + shape.h / 2}
        text-anchor="middle"
        transform="rotate(-90 {shape.x - 8} {shape.y + shape.h / 2})"
        class="dim">{shape.downLabel}</text>
    {:else}
      <rect x={(W - BOX_W) / 2} y={TOP} width={BOX_W} height="120" rx="6" class="empty" />
      <text x={W / 2} y={TOP + 65} text-anchor="middle" class="hint">Your bed shows here</text>
    {/if}
  </svg>
  <figcaption>
    {#if bed}
      <strong>{bedSizeLabel(bed)}</strong> · {bedAreaSqFt(bed)} sq ft{orientation ? '' : ' · pick a direction'}
    {:else}
      Pick a size to see your bed.
    {/if}
  </figcaption>
</figure>

<style>
  figure {
    margin: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
    align-items: center;
  }
  svg {
    width: 100%;
    max-width: 420px;
    height: auto;
  }
  .bed {
    fill: var(--soil);
    stroke: var(--line);
    stroke-width: 2;
  }
  .empty {
    fill: none;
    stroke: var(--line);
    stroke-width: 2;
    stroke-dasharray: 6 6;
  }
  .needle {
    fill: var(--accent);
  }
  .compass,
  .dim,
  .hint {
    font-family: var(--font-body);
    fill: var(--muted);
  }
  .compass {
    font-size: 13px;
    font-weight: 700;
  }
  .dim {
    font-size: 14px;
  }
  .hint {
    font-size: 15px;
  }
  figcaption {
    font-size: 15px;
    color: var(--muted);
  }
  figcaption strong {
    color: var(--text);
  }
</style>
