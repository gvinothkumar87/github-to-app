import * as XLSX from 'xlsx';

type ExcelDay = { t: 'n'; v: number; z: 'dd/mm/yyyy' };
type Value = string | number | boolean | ExcelDay | null | undefined;
export type ExcelReport = {
  rows: Record<string, Value>[];
  summary?: Record<string, Value>;
};

export function excelDate(date?: string | null): ExcelDay | null {
  if (!date) return null;
  // Date-only database values have no time zone. Use Excel's 1900 date system.
  const day = Date.parse(date.slice(0, 10) + 'T00:00:00Z');
  if (!Number.isFinite(day)) throw new Error('Invalid report date.');
  return { t: 'n', v: (day - Date.UTC(1899, 11, 30)) / 86400000, z: 'dd/mm/yyyy' };
}

function sheet(rows: ExcelReport['rows']) {
  const headers = Object.keys(rows[0]);
  const ws = XLSX.utils.json_to_sheet(rows, { dateNF: 'dd/mm/yyyy' });
  ws['!autofilter'] = { ref: ws['!ref']! };
  ws['!cols'] = headers.map((header, c) => {
    let width = Math.max(14, header.length + 5);
    rows.forEach((row, r) => {
      const value = row[header];
      if (typeof value === 'string') width = Math.max(width, Math.min(value.length + 3, 60));
      if (typeof value === 'number') {
        if (!Number.isFinite(value)) throw new Error('Invalid number in ' + header);
        const cell = ws[XLSX.utils.encode_cell({ r: r + 1, c })];
        cell.z = header.includes('₹') ? '#,##0.00##' : Number.isInteger(value) ? '#,##0' : '#,##0.00##';
      }
    });
    return { wch: width };
  });
  return ws;
}

export function reportWorkbook(title: string, {rows, summary}: ExcelReport) {
  if (!rows.length && !summary) throw new Error('No records for the selected filters.');
  const book = XLSX.utils.book_new();
  if (rows.length) XLSX.utils.book_append_sheet(book, sheet(rows), title.slice(0,31));
  if (summary) XLSX.utils.book_append_sheet(book, sheet([summary]), 'Summary');
  return book;
}

export async function saveReport(title: string, report: ExcelReport) {
  const book = reportWorkbook(title, report);
  const filename = title.replace(/[^a-z0-9]+/gi, '-') + '-' + new Date().toLocaleDateString('sv-SE') + '.xlsx';
  await saveWorkbook(book, filename);
}

export async function saveWorkbook(book: XLSX.WorkBook, filename: string) {
  const { Capacitor } = await import('@capacitor/core');
  if (Capacitor.isNativePlatform()) {
    const { Filesystem, Directory } = await import('@capacitor/filesystem');
    const { Share } = await import('@capacitor/share');
    const { uri } = await Filesystem.writeFile({
      directory: Directory.Cache, path: filename,
      data: XLSX.write(book, { bookType: 'xlsx', type: 'base64', compression: true }),
    });
    await Share.share({ title: filename, files: [uri] });
  } else {
    XLSX.writeFile(book, filename, { compression: true });
  }
}
