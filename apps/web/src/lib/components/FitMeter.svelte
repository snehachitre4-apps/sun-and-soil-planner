<script lang="ts">
  import { singularName, type CapacityReport, type FitFix } from '@sun-and-soil/domain';

  /**
   * "Does it fit?" for the bed: a status, a bar, and, when the bed is too full, the smallest fix.
   * compact: the short version that stays at the top of the list on phones.
   */
  let {
    report,
    fix,
    fixCropName,
    compact = false
  }: { report: CapacityReport; fix: FitFix | null; fixCropName: string | null; compact?: boolean } = $props();

  const sqft = (sqIn: number) => Math.round((sqIn / 144) * 10) / 10;
  const used = $derived(report.plantings.reduce((s, p) => s + p.areaSqIn, 0));
  const STATUS = {
    ok: 'Room to spare',
    near: 'Nearly full',
    tight: 'Tight fit',
    over: 'Too full'
  } as const;
  const warn = $derived(report.status === 'over' || report.status === 'tight');

  const tip = $derived.by(() => {
    if (!fix) return null;
    const over = `Over by ${sqft(fix.overSqIn)} sq ft at normal spacing.`;
    if (fix.kind === 'remove-more') return `${over} Remove some plants: no one crop can free enough room on its own.`;
    const fewer = `${fix.count} fewer ${singularName(fixCropName ?? 'Plant')} plant${fix.count === 1 ? '' : 's'}`;
    return `${over} Try ${fewer}${fix.orTrellis ? ', or grow them on a trellis' : ''}. Plants need this space to grow well.`;
  });
</script>

<section class="meter" class:compact aria-label="Bed space used">
  <div class="top">
    <span class="status" class:warn>{STATUS[report.status]}</span>
    <span class="used">{sqft(used)} of {sqft(report.bedAreaSqIn)} sq ft</span>
  </div>
  <div class="track" aria-hidden="true">
    <div class="fill" class:warn style:width="{Math.min(100, report.percentTypical)}%"></div>
  </div>
  {#if warn && tip}
    <div class="alert" role="alert">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"
        stroke-linejoin="round" aria-hidden="true"><path d="M12 9v4 M12 17h.01 M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /></svg>
      <span>
        <strong>{report.status === 'over' ? 'Too many plants for this bed' : 'Only fits packed tight'}</strong>
        <span class="tip">{tip}</span>
        {#if report.status === 'tight' && !compact}<span class="tip">It fits only at the guide's closest spacing.</span>{/if}
      </span>
    </div>
  {/if}
</section>

<style>
  .meter {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .top {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    font-size: 16px;
  }
  .status {
    font-weight: 700;
  }
  .status.warn {
    color: var(--accent-2);
  }
  .used {
    color: var(--muted);
  }
  .track {
    height: 10px;
    border-radius: 5px;
    overflow: hidden;
    background: var(--soft);
  }
  .fill {
    height: 10px;
    background: var(--accent);
    transition: width 0.2s ease-out;
  }
  .fill.warn {
    background: var(--accent-2);
  }
  @media (prefers-reduced-motion: reduce) {
    .fill { transition: none; }
  }
  .alert {
    display: flex;
    gap: 10px;
    padding: 10px 0 2px;
    border-top: 2px solid var(--accent-2);
    color: var(--accent-2);
  }
  .alert svg {
    flex-shrink: 0;
  }
  .alert > span {
    display: flex;
    flex-direction: column;
    gap: 2px;
    color: var(--text);
  }
  .tip {
    font-size: 15px;
    line-height: 1.45;
    color: var(--muted);
  }
  .compact .top {
    font-size: 15px;
  }
</style>
