// ---------------------------------------------------------------------------
// CSV export.
//
// Several screens used to answer an "Export" click with a toast and no file.
// This is the one place that turns rows into a downloadable CSV so every
// export button produces something the user can actually open.
// ---------------------------------------------------------------------------

/** Quote a cell so commas, quotes and newlines survive the round-trip. */
function cell(value: unknown): string {
  if (value === null || value === undefined) return '';
  const s = String(value);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export interface CsvColumn<T> {
  header: string;
  value: (row: T) => unknown;
}

/** Build CSV text from rows using an explicit column list. */
export function toCsv<T>(rows: T[], columns: CsvColumn<T>[]): string {
  const head = columns.map((c) => cell(c.header)).join(',');
  const body = rows.map((r) => columns.map((c) => cell(c.value(r))).join(','));
  return [head, ...body].join('\r\n');
}

/** Trigger a browser download for already-built CSV text. */
export function downloadCsvText(text: string, filename: string): void {
  // The BOM keeps Excel from mangling non-ASCII crop and buyer names.
  const blob = new Blob(['\uFEFF' + text], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // Revoking immediately can cancel the download in some browsers.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Convenience: build and download in one call. */
export function downloadCsv<T>(rows: T[], columns: CsvColumn<T>[], filename: string): number {
  downloadCsvText(toCsv(rows, columns), filename);
  return rows.length;
}
