// อ่าน/เขียนไฟล์ Excel (.xlsx) แบบไม่พึ่งไลบรารีภายนอก
import { readZip, writeZip } from './zip.js';

const dec = new TextDecoder();

function decodeXml(s) {
  return String(s)
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&amp;/g, '&');
}

function encodeXml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    // ตัดอักขระควบคุมที่ XML ไม่อนุญาต
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
}

function attr(tag, name) {
  const m = new RegExp(`\\b${name}="([^"]*)"`).exec(tag);
  return m ? decodeXml(m[1]) : null;
}

function colToIndex(letters) {
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

export function indexToCol(i) {
  let s = '';
  let n = i + 1;
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function textOf(xml) {
  const out = [];
  const re = /<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g;
  let m;
  while ((m = re.exec(xml))) out.push(decodeXml(m[1]));
  return out.join('');
}

function resolvePath(target) {
  let t = target.replace(/^\//, '');
  if (!t.startsWith('xl/')) t = `xl/${t}`;
  return t;
}

/** อ่านไฟล์ xlsx คืน [{name, rows: string[][]}] */
export async function readXlsx(buffer) {
  const files = await readZip(buffer);
  const get = (n) => (files.has(n) ? dec.decode(files.get(n)) : null);
  const wb = get('xl/workbook.xml');
  if (!wb) throw new Error('ไม่พบข้อมูลสมุดงานในไฟล์ Excel (รองรับเฉพาะ .xlsx)');
  const rels = get('xl/_rels/workbook.xml.rels') || '';
  const relMap = new Map();
  for (const m of rels.matchAll(/<(?:\w+:)?Relationship\b[^>]*>/g)) relMap.set(attr(m[0], 'Id'), attr(m[0], 'Target'));
  const shared = [];
  const ss = get('xl/sharedStrings.xml');
  if (ss) for (const m of ss.matchAll(/<(?:\w+:)?si>([\s\S]*?)<\/(?:\w+:)?si>/g)) shared.push(textOf(m[1]));

  const sheets = [];
  for (const m of wb.matchAll(/<(?:\w+:)?sheet\b[^>]*\/?>/g)) {
    const name = attr(m[0], 'name');
    const rid = attr(m[0], 'r:id') || attr(m[0], 'id');
    const target = relMap.get(rid);
    if (!target) continue;
    const xml = get(resolvePath(target));
    if (!xml) continue;
    const rows = [];
    for (const rm of xml.matchAll(/<(?:\w+:)?row\b([^>]*)>([\s\S]*?)<\/(?:\w+:)?row>/g)) {
      const rIdx = Number(attr(`<row ${rm[1]}>`, 'r') || rows.length + 1) - 1;
      const row = [];
      for (const cm of rm[2].matchAll(/<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
        const head = `<c ${cm[1]}>`;
        const ref = attr(head, 'r');
        const type = attr(head, 't');
        const body = cm[2] || '';
        const col = ref ? colToIndex(ref.replace(/\d+/g, '')) : row.length;
        let value = '';
        const vm = /<(?:\w+:)?v>([\s\S]*?)<\/(?:\w+:)?v>/.exec(body);
        if (type === 's') value = vm ? shared[Number(vm[1])] ?? '' : '';
        else if (type === 'inlineStr') value = textOf(body);
        else if (type === 'b') value = vm && vm[1] === '1' ? 'TRUE' : 'FALSE';
        else value = vm ? decodeXml(vm[1]) : '';
        row[col] = String(value).trim();
      }
      for (let i = 0; i < row.length; i += 1) if (row[i] === undefined) row[i] = '';
      rows[rIdx] = row;
    }
    for (let i = 0; i < rows.length; i += 1) if (!rows[i]) rows[i] = [];
    sheets.push({ name, rows });
  }
  return sheets;
}

// สไตล์ที่ใช้ในไฟล์ส่งออก
export const XS = { normal: 0, header: 1, cell: 2, title: 3, center: 4, lunch: 5, subtitle: 6, ok: 7, bad: 8 };

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="5">
<font><sz val="11"/><name val="Tahoma"/></font>
<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Tahoma"/></font>
<font><b/><sz val="14"/><color rgb="FF1F3A4D"/><name val="Tahoma"/></font>
<font><sz val="10"/><color rgb="FF55626E"/><name val="Tahoma"/></font>
<font><b/><sz val="11"/><name val="Tahoma"/></font>
</fonts>
<fills count="6">
<fill><patternFill patternType="none"/></fill>
<fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF2F6F8F"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFEEF1F4"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFE3F4EA"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFFBE6E4"/><bgColor indexed="64"/></patternFill></fill>
</fills>
<borders count="2">
<border><left/><right/><top/><bottom/><diagonal/></border>
<border><left style="thin"><color rgb="FFC9D1D9"/></left><right style="thin"><color rgb="FFC9D1D9"/></right><top style="thin"><color rgb="FFC9D1D9"/></top><bottom style="thin"><color rgb="FFC9D1D9"/></bottom><diagonal/></border>
</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="9">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="3" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="4" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="4" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

function safeSheetName(name, used) {
  let n = String(name || 'Sheet').replace(/[\[\]:*?/\\]/g, '-').slice(0, 31) || 'Sheet';
  let k = 2;
  const base = n;
  while (used.has(n.toLowerCase())) {
    const suffix = ` (${k})`;
    n = base.slice(0, 31 - suffix.length) + suffix;
    k += 1;
  }
  used.add(n.toLowerCase());
  return n;
}

function sheetXml(sheet) {
  const rows = sheet.rows || [];
  const cols = sheet.cols || [];
  let xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">';
  if (sheet.freeze) xml += `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${sheet.freeze}" topLeftCell="A${sheet.freeze + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`;
  if (cols.length) xml += `<cols>${cols.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>`;
  xml += '<sheetData>';
  rows.forEach((row, ri) => {
    const height = sheet.heights && sheet.heights[ri];
    xml += `<row r="${ri + 1}"${height ? ` ht="${height}" customHeight="1"` : ''}>`;
    (row || []).forEach((cell, ci) => {
      if (cell === undefined || cell === null) return;
      const obj = typeof cell === 'object' ? cell : { v: cell };
      const ref = `${indexToCol(ci)}${ri + 1}`;
      const s = obj.s ?? sheet.defaultStyle ?? 0;
      if (obj.v === '' || obj.v === undefined || obj.v === null) {
        if (s) xml += `<c r="${ref}" s="${s}"/>`;
        return;
      }
      if (typeof obj.v === 'number' && Number.isFinite(obj.v)) xml += `<c r="${ref}" s="${s}"><v>${obj.v}</v></c>`;
      else xml += `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${encodeXml(obj.v)}</t></is></c>`;
    });
    xml += '</row>';
  });
  xml += '</sheetData>';
  if (sheet.merges && sheet.merges.length) xml += `<mergeCells count="${sheet.merges.length}">${sheet.merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>`;
  xml += '<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>';
  if (sheet.landscape) xml += '<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>';
  xml += '</worksheet>';
  return xml;
}

/** sheets: [{name, rows, cols, merges, freeze, heights, landscape}] -> Uint8Array ของไฟล์ xlsx */
export function writeXlsx(sheets) {
  const used = new Set();
  const named = sheets.map((s) => ({ ...s, name: safeSheetName(s.name, used) }));
  const entries = [];
  entries.push({
    name: '[Content_Types].xml',
    data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${named.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`,
  });
  entries.push({
    name: '_rels/.rels',
    data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
  });
  entries.push({
    name: 'xl/workbook.xml',
    data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${named.map((s, i) => `<sheet name="${encodeXml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
  });
  entries.push({
    name: 'xl/_rels/workbook.xml.rels',
    data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${named.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${named.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
  });
  entries.push({ name: 'xl/styles.xml', data: STYLES });
  named.forEach((s, i) => entries.push({ name: `xl/worksheets/sheet${i + 1}.xml`, data: sheetXml(s) }));
  return writeZip(entries);
}
