/**
 * Reads the files out of a tar stream one at a time, so the 570 MB NOAA archive never has to sit
 * in memory or on disk unpacked. Handles the plain "ustar" format the archive uses (short names,
 * regular files); anything else is skipped. Small enough to read in one sitting, and it saves a
 * dependency whose releases churn weekly.
 */
export interface TarEntry {
  name: string;
  data: Buffer;
}

const BLOCK = 512;

export async function* readTar(chunks: AsyncIterable<Buffer | Uint8Array>): AsyncGenerator<TarEntry> {
  let pending: Buffer = Buffer.alloc(0);
  let current: { name: string; size: number; keep: boolean } | null = null;

  for await (const chunk of chunks) {
    pending = pending.length ? Buffer.concat([pending, chunk]) : Buffer.from(chunk);

    while (true) {
      if (!current) {
        if (pending.length < BLOCK) break;
        const header = pending.subarray(0, BLOCK);
        pending = pending.subarray(BLOCK);
        if (header.every((b) => b === 0)) return; // two zero blocks end the archive; one is enough here
        current = parseHeader(header);
      }
      const padded = Math.ceil(current.size / BLOCK) * BLOCK;
      if (pending.length < padded) break;
      if (current.keep) yield { name: current.name, data: Buffer.from(pending.subarray(0, current.size)) };
      pending = pending.subarray(padded);
      current = null;
    }
  }
  if (current || pending.length) throw new RangeError('The tar archive ended in the middle of a file.');
}

function parseHeader(header: Buffer): { name: string; size: number; keep: boolean } {
  const text = (start: number, length: number) => {
    const raw = header.subarray(start, start + length);
    const end = raw.indexOf(0);
    return raw.subarray(0, end === -1 ? length : end).toString('utf8');
  };

  // The checksum is the byte sum of the header with its own 8-byte field read as spaces.
  const stored = parseInt(text(148, 8).trim(), 8);
  let sum = 0;
  for (let i = 0; i < BLOCK; i++) sum += i >= 148 && i < 156 ? 32 : header[i]!;
  if (stored !== sum) throw new RangeError('The tar archive is damaged (header checksum mismatch).');

  const size = parseInt(text(124, 12).trim() || '0', 8);
  const type = String.fromCharCode(header[156]!);
  const prefix = text(345, 155);
  const name = prefix ? `${prefix}/${text(0, 100)}` : text(0, 100);
  return { name, size, keep: type === '0' || type === '\0' };
}
