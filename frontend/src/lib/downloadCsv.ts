/** 下載 CSV；開頭加 BOM，Excel 才會用 UTF-8 開中文 */
export function downloadCsv(filename: string, rows: readonly (readonly string[])[]): void {
  const escape = (value: string) => (/[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);
  const csv = rows.map((line) => line.map(escape).join(',')).join('\n');
  downloadBlob(filename, new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }));
}

export function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}
