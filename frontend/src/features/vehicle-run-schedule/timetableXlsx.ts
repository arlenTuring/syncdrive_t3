import { DEVIATIONS } from './runScheduleData';
import type { CardLane } from './runScheduleData';
import type { Arrival, HourGrid } from './vehicleArrivals';

/** Excel 內容的字色（試算表是白底，跟畫面的深色色票分開） */
const LANE_ARGB: Record<CardLane, string> = { line: 'FF1D4ED8', yard: 'FF7E22CE', dispatch: 'FF6B7280' };
const TEXT_ARGB = 'FF111827';
const ABNORMAL_ARGB = 'FFDC2626';

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const NS = 'http://schemas.openxmlformats.org';
const MAIN = `${NS}/spreadsheetml/2006/main`;
const REL = `${NS}/officeDocument/2006/relationships`;

const escapeXml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const columnName = (index: number): string => (index < 26 ? '' : columnName(Math.floor(index / 26) - 1)) + String.fromCharCode(65 + (index % 26));

const run = (text: string, argb: string, size: number, bold: boolean, strike: boolean) =>
  `<r><rPr>${bold ? '<b/>' : ''}${strike ? '<strike/>' : ''}<sz val="${size}"/><color rgb="${argb}"/><rFont val="Calibri"/></rPr><t xml:space="preserve">${escapeXml(text)}</t></r>`;

function arrivalCell(ref: string, item: Arrival, minuteOf: (ms: number) => string): string {
  const abnormal = !item.cancelled && item.card.flags.some((flag) => DEVIATIONS.has(flag));
  return `<c r="${ref}" s="1" t="inlineStr"><is>${run(`${minuteOf(item.at)}\n`, abnormal ? ABNORMAL_ARGB : TEXT_ARGB, 12, true, item.cancelled)}${run(item.place ?? '—', LANE_ARGB[item.lane], 10, false, item.cancelled)}</is></c>`;
}

const textCell = (ref: string, text: string) => `<c r="${ref}" s="2" t="inlineStr"><is><t xml:space="preserve">${escapeXml(text)}</t></is></c>`;

/**
 * 版面跟畫面一樣：直的是車、橫的是小時，每個「幾分／到哪裡」各佔一格。
 * 小時標題橫向合併、車號直向合併。
 */
function sheetXml(input: TimetableXlsxInput): string {
  const { rows, columns } = input.grid;
  const merges: string[] = [];
  const merge = (from: string, to: string) => {
    if (from !== to) merges.push(`<mergeCell ref="${from}:${to}"/>`); // 只有一格的合併會讓 Excel 說檔案損壞
  };
  const width = input.hours.length * columns;
  const lines: string[] = [];

  let header = textCell('A1', input.vehicleHeader);
  for (let index = 0; index < width; index += 1) {
    const ref = `${columnName(index + 1)}1`;
    header += index % columns === 0 ? textCell(ref, input.hours[index / columns]!) : `<c r="${ref}" s="2"/>`;
  }
  input.hours.forEach((_, hour) => merge(`${columnName(hour * columns + 1)}1`, `${columnName((hour + 1) * columns)}1`));
  lines.push(`<row r="1" ht="24" customHeight="1">${header}</row>`);

  let rowNumber = 2;
  for (const [code, hours] of rows) {
    const height = Math.max(1, ...hours.map((items) => Math.ceil(items.length / columns)));
    for (let line = 0; line < height; line += 1) {
      const row = rowNumber + line;
      let cells = line === 0 ? textCell(`A${row}`, code) : `<c r="A${row}" s="2"/>`;
      for (let index = 0; index < width; index += 1) {
        const item = hours[Math.floor(index / columns)]?.[line * columns + (index % columns)];
        const ref = `${columnName(index + 1)}${row}`;
        cells += item ? arrivalCell(ref, item, input.minuteOf) : `<c r="${ref}" s="1"/>`;
      }
      lines.push(`<row r="${row}" ht="36" customHeight="1">${cells}</row>`);
    }
    merge(`A${rowNumber}`, `A${rowNumber + height - 1}`);
    rowNumber += height;
  }

  return `${XML}<worksheet xmlns="${MAIN}"><sheetViews><sheetView workbookViewId="0"><pane xSplit="1" ySplit="1" topLeftCell="B2" activePane="bottomRight" state="frozen"/></sheetView></sheetViews>`
    + `<cols><col min="1" max="1" width="12" customWidth="1"/>${width ? `<col min="2" max="${width + 1}" width="10" customWidth="1"/>` : ''}</cols>`
    + `<sheetData>${lines.join('')}</sheetData>${merges.length ? `<mergeCells count="${merges.length}">${merges.join('')}</mergeCells>` : ''}</worksheet>`;
}

// 0＝預設（Excel 規定要有）、1＝班次格、2＝標題與車號
const STYLES = `${XML}<styleSheet xmlns="${MAIN}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="12"/><name val="Calibri"/></font></fonts>`
  + '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF3F4F6"/></patternFill></fill></fills>'
  + `<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>${['left', 'right', 'top', 'bottom'].map((side) => `<${side} style="thin"><color rgb="FFD1D5DB"/></${side}>`).join('')}<diagonal/></border></borders>`
  + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
  + ['0" fillId="0', '1" fillId="2'].map((font) => `<xf numFmtId="0" fontId="${font}" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>`).join('')
  + '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let bit = 0; bit < 8; bit += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (const byte of data) c = CRC_TABLE[(c ^ byte) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** xlsx 就是一包 zip；只存不壓縮，不必為了一個匯出加套件 */
function zip(files: Record<string, string>): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder();
  const bodies: Uint8Array[] = [];
  const directory: Uint8Array[] = [];
  let offset = 0;
  const record = (signature: number, fields: readonly (readonly [bytes: 2 | 4, value: number])[], name: Uint8Array) => {
    const bytes = new Uint8Array(4 + fields.reduce((sum, [size]) => sum + size, 0) + name.length);
    const view = new DataView(bytes.buffer);
    view.setUint32(0, signature, true);
    let at = 4;
    for (const [size, value] of fields) {
      if (size === 2) view.setUint16(at, value, true);
      else view.setUint32(at, value, true);
      at += size;
    }
    bytes.set(name, at);
    return bytes;
  };
  for (const [path, text] of Object.entries(files)) {
    const name = encoder.encode(path);
    const data = encoder.encode(text);
    // 版本、旗標、不壓縮、時間、日期（1980-01-01）、CRC、大小 ×2、檔名長度、額外欄位長度
    const common = [[2, 20], [2, 0], [2, 0], [2, 0], [2, 0x21], [4, crc32(data)], [4, data.length], [4, data.length], [2, name.length], [2, 0]] as const;
    const local = record(0x04034b50, common, name);
    directory.push(record(0x02014b50, [[2, 20], ...common, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]], name));
    bodies.push(local, data);
    offset += local.length + data.length;
  }
  const directorySize = directory.reduce((sum, part) => sum + part.length, 0);
  const end = record(0x06054b50, [[2, 0], [2, 0], [2, directory.length], [2, directory.length], [4, directorySize], [4, offset], [2, 0]], new Uint8Array());
  const out = new Uint8Array(offset + directorySize + end.length);
  let at = 0;
  for (const part of [...bodies, ...directory, end]) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

export type TimetableXlsxInput = {
  grid: HourGrid;
  /** 每小時的標題，順序同 grid */
  hours: readonly string[];
  vehicleHeader: string;
  minuteOf: (ms: number) => string;
};

export function timetableXlsx(input: TimetableXlsxInput): Uint8Array<ArrayBuffer> {
  return zip({
    '[Content_Types].xml': `${XML}<Types xmlns="${NS}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    '_rels/.rels': `${XML}<Relationships xmlns="${NS}/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${XML}<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets><sheet name="Schedule" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${XML}<Relationships xmlns="${NS}/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
    'xl/worksheets/sheet1.xml': sheetXml(input),
    'xl/styles.xml': STYLES,
  });
}
