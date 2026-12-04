import { describe, expect, it } from 'vitest';
import { parseCsv, parseCsvRows } from '../src/csv.ts';

describe('parseCsv', () => {
  it('reads a NOAA-style row with a quoted comma and padded numbers', () => {
    const text = '"STATION","NAME","ANN-TMIN-PRBLST-T32FP50"\n"USC00144972","MANHATTAN, KS US","   04/16"\n';
    expect(parseCsv(text)).toEqual([
      { STATION: 'USC00144972', NAME: 'MANHATTAN, KS US', 'ANN-TMIN-PRBLST-T32FP50': '   04/16' },
    ]);
  });

  it('reads the tab-separated Census gazetteer with Windows line ends', () => {
    const text = 'GEOID\tINTPTLAT\tINTPTLONG                    \r\n66502\t39.2\t-96.6\r\n';
    expect(parseCsv(text, '\t')).toEqual([{ GEOID: '66502', INTPTLAT: '39.2', 'INTPTLONG                    ': '-96.6' }]);
  });

  it('keeps doubled quotes, skips blank lines and a byte order mark', () => {
    expect(parseCsvRows('﻿a,b\n"say ""hi""",2\n\n')).toEqual([['a', 'b'], ['say "hi"', '2'], ['']]);
    expect(parseCsv('a,b\n"say ""hi""",2\n\n')).toEqual([{ a: 'say "hi"', b: '2' }]);
  });

  it('reads a last line with no line end, and an empty file', () => {
    expect(parseCsv('zipcode,zone\n66502,6b')).toEqual([{ zipcode: '66502', zone: '6b' }]);
    expect(parseCsv('')).toEqual([]);
  });

  it('rejects a row with the wrong number of fields or an unclosed quote', () => {
    expect(() => parseCsv('a,b\n1,2,3\n')).toThrow(RangeError);
    expect(() => parseCsv('a,b\n"1,2\n')).toThrow(RangeError);
  });
});
