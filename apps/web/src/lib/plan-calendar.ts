import { monthDayLabel, taskTitle, toIcs, type Countdown, type PlantingTimeFile } from '@sun-and-soil/domain';

/** Downloads every planting window as an .ics file that Google, Apple and Outlook calendars open. */
export function downloadPlantingCalendar(countdown: Countdown, nameOf: (id: string) => string, file: PlantingTimeFile): void {
  const md = (iso: string) => monthDayLabel(iso.slice(5))!;
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const events = countdown.tasks.map((t) => {
    const src = file.sources[t.source];
    return {
      uid: `${t.cropId}-${t.kind}-${t.from}@sun-and-soil-planner`,
      from: t.from,
      to: t.to,
      title: taskTitle(t, nameOf(t.cropId)),
      description: `Any day in this window works. Counted from your average last frost, ${md(countdown.frostDate)}. Source: ${src?.publisher ?? ''} ${src?.url ?? ''}`
    };
  });
  const blob = new Blob([toIcs(events, stamp)], { type: 'text/calendar' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'sun-and-soil-planting.ics';
  a.click();
  URL.revokeObjectURL(a.href);
}
