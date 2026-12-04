/**
 * A small CSV reader for the official climate files: quoted fields ("MANHATTAN, KS US"),
 * doubled quotes inside them, CRLF or LF line ends, and a header row. Tab-separated files
 * (the Census gazetteer) use the same reader with delimiter '\t'.
 */
export function parseCsv(text: string, delimiter = ','): Record<string, string>[] {
  const rows = parseCsvRows(text, delimiter);
  const header = rows.shift();
  if (!header) return [];
  return rows
    .filter((cells) => cells.some((c) => c.trim() !== ''))
    .map((cells) => {
      if (cells.length !== header.length) {
        throw new RangeError(`CSV row has ${cells.length} fields, header has ${header.length}.`);
      }
      return Object.fromEntries(header.map((name, i) => [name, cells[i]!]));
    });
}

/** Splits text into rows of fields. Exported for tests. */
export function parseCsvRows(text: string, delimiter = ','): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let i = 0;
  // Skip a UTF-8 byte order mark, which some Windows tools add.
  if (text.charCodeAt(0) === 0xfeff) i = 1;

  for (; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
      } else {
        field += ch;
      }
    } else if (ch === '"' && field === '') {
      quoted = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (quoted) throw new RangeError('CSV ends inside a quoted field.');
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}
