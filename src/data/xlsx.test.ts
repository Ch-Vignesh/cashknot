import { describe, expect, it } from 'vitest';
import { toExcel } from './backup';
import { sampleSnapshot } from './sampleSnapshot';
import { crc32, toXlsx } from './xlsx';

/** Reads a stored (uncompressed) zip, checking each file's checksum. */
function unzip(bytes: Uint8Array): Map<string, string> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const files = new Map<string, string>();
  const decoder = new TextDecoder();
  let at = 0;
  while (view.getUint32(at, true) === 0x04034b50) {
    expect(view.getUint16(at + 8, true)).toBe(0); // stored
    const crc = view.getUint32(at + 14, true);
    const size = view.getUint32(at + 18, true);
    const nameLength = view.getUint16(at + 26, true);
    const name = decoder.decode(bytes.subarray(at + 30, at + 30 + nameLength));
    const data = bytes.subarray(at + 30 + nameLength, at + 30 + nameLength + size);
    expect(crc32(data), name).toBe(crc);
    files.set(name, decoder.decode(data));
    at += 30 + nameLength + size;
  }
  // Then the central directory, and the end record pointing at it.
  expect(view.getUint32(at, true)).toBe(0x02014b50);
  expect(view.getUint32(bytes.length - 22, true)).toBe(0x06054b50);
  expect(view.getUint16(bytes.length - 22 + 10, true)).toBe(files.size);
  return files;
}

function parseXml(xml: string): Document {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  expect(doc.getElementsByTagName('parsererror')).toHaveLength(0);
  return doc;
}

describe('xlsx', () => {
  it('checksums match the standard CRC-32', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });

  it('writes a valid package with text, numbers, dates and escaped characters', () => {
    const files = unzip(
      toXlsx([
        {
          name: 'Entries',
          rows: [
            [{ header: 'Date' }, { header: 'Title' }, { header: 'Amount' }],
            [{ date: '2026-10-01' }, 'Tea & <snacks> "café"', { money: 70.5 }],
            [{ date: '1900-03-01' }, null, 3],
          ],
        },
      ]),
    );
    expect([...files.keys()]).toEqual([
      '[Content_Types].xml',
      '_rels/.rels',
      'xl/workbook.xml',
      'xl/_rels/workbook.xml.rels',
      'xl/styles.xml',
      'xl/worksheets/sheet1.xml',
    ]);
    for (const xml of files.values()) parseXml(xml);

    const sheet = parseXml(files.get('xl/worksheets/sheet1.xml')!);
    const cell = (ref: string) =>
      [...sheet.getElementsByTagName('c')].find((c) => c.getAttribute('r') === ref);
    // 1 Oct 2026 is day 46296 in spreadsheet dates; 1 Mar 1900 is 61.
    expect(cell('A2')?.textContent).toBe('46296');
    expect(cell('A3')?.textContent).toBe('61');
    expect(cell('B2')?.textContent).toBe('Tea & <snacks> "café"');
    expect(cell('C2')?.getAttribute('s')).toBe('2');
    expect(cell('B3')).toBeUndefined();
  });

  it('exports CashKnot data as Entries and Months sheets', () => {
    const snapshot = sampleSnapshot();
    const files = unzip(toExcel(snapshot));
    const workbook = parseXml(files.get('xl/workbook.xml')!);
    expect([...workbook.getElementsByTagName('sheet')].map((s) => s.getAttribute('name'))).toEqual([
      'Entries',
      'Months',
    ]);
    const entries = parseXml(files.get('xl/worksheets/sheet1.xml')!);
    const live = snapshot.entries.filter((e) => e.deletedAt === null).length;
    expect(entries.getElementsByTagName('row')).toHaveLength(live + 1);
    const months = parseXml(files.get('xl/worksheets/sheet2.xml')!);
    expect(months.documentElement.textContent).toContain('2026-11');
  });
});
