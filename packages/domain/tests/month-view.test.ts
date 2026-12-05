import { describe, expect, it } from 'vitest';
import { monthWeeks, startMonth, taskMonths, tasksInMonth, type PlantingTask } from '../src/index.ts';

const task = (cropId: string, kind: PlantingTask['kind'], from: string, to: string): PlantingTask => ({ cropId, kind, from, to, source: 'x' });
const kale = task('kale', 'start-indoors', '2027-01-28', '2027-02-11');
const pepper = task('peppers', 'start-indoors', '2027-02-16', '2027-03-02');
const tomato = task('tomato', 'start-indoors', '2027-02-23', '2027-03-09');
const beans = task('beans-bush', 'sow', '2027-05-04', '2027-06-01');
const all = [beans, tomato, kale, pepper];

describe('month view', () => {
  it('lists every month from the first window to the last', () => {
    expect(taskMonths(all)).toEqual(['2027-01', '2027-02', '2027-03', '2027-04', '2027-05', '2027-06']);
    expect(taskMonths([task('a', 'sow', '2026-12-20', '2027-01-03')])).toEqual(['2026-12', '2027-01']);
    expect(taskMonths([])).toEqual([]);
  });

  it("opens on today's month when it has jobs, else the nearest end", () => {
    expect(startMonth(all, '2027-03-05')).toBe('2027-03');
    expect(startMonth(all, '2026-12-05')).toBe('2027-01');
    expect(startMonth(all, '2027-08-01')).toBe('2027-06');
    expect(startMonth([], '2027-03-05')).toBeNull();
  });

  it('keeps only the windows that touch the month, earliest first', () => {
    expect(tasksInMonth(all, '2027-02').map((t) => t.cropId)).toEqual(['kale', 'peppers', 'tomato']);
    expect(tasksInMonth(all, '2027-04')).toEqual([]);
  });

  it('lays February 2027 out from Sunday, with bars cut to each week', () => {
    const weeks = monthWeeks(all, '2027-02');
    expect(weeks).toHaveLength(5); // Feb 1 2027 is a Monday; Feb 28 is a Sunday
    expect(weeks[0]!.days).toEqual([null, '2027-02-01', '2027-02-02', '2027-02-03', '2027-02-04', '2027-02-05', '2027-02-06']);
    expect(weeks[4]!.days[0]).toBe('2027-02-28');
    // Kale started in January: the first week's bar begins on the 1st (Monday) and says it continues.
    expect(weeks[0]!.bars).toEqual([{ task: kale, fromCol: 2, toCol: 7, lane: 0, continued: true }]);
    expect(weeks[1]!.bars[0]).toMatchObject({ fromCol: 1, toCol: 5, continued: true });
  });

  it('stacks overlapping windows in separate lanes', () => {
    const week = monthWeeks(all, '2027-02')[3]!; // Feb 21 to 27
    expect(week.bars.map((b) => [b.task.cropId, b.fromCol, b.toCol, b.lane])).toEqual([
      ['peppers', 1, 7, 0],
      ['tomato', 3, 7, 1]
    ]);
    // A later window that starts after an earlier one ends reuses its lane.
    const reuse = monthWeeks([task('a', 'sow', '2027-03-01', '2027-03-02'), task('b', 'sow', '2027-03-04', '2027-03-05')], '2027-03')[0]!;
    expect(reuse.bars.map((b) => b.lane)).toEqual([0, 0]);
  });
});
