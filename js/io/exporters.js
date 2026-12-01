// ส่งออกตารางสอนและแม่แบบข้อมูลเป็น CSV, Excel, JSON และ PDF
import { TABLES, SETTINGS_FIELDS } from '../core/schema.js';
import { formatTimeRanges } from '../core/time.js';
import { buildGrid, cellLines } from '../core/grid.js';
import { toCSV } from './csv.js';
import { writeXlsx, XS, indexToCol } from './xlsx.js';

const LESSON_HEADERS = ['ลำดับ', 'วัน', 'เวลาเริ่ม', 'เวลาสิ้นสุด', 'จำนวนคาบ', 'กลุ่มเรียน', 'รหัสวิชา', 'ชื่อวิชา', 'หมวดวิชา', 'ครูผู้สอน', 'ตำแหน่งครู', 'ห้อง/สถานที่', 'ประเภทห้อง', 'หมายเหตุ'];

function lessonRow(l, i) {
  const notes = [];
  if (l.combined) notes.push('เรียนรวม');
  if (l.late) notes.push('เลิกหลังเวลาที่ควร');
  if (!l.placed) notes.push('ยังจัดไม่ได้');
  return [i + 1, l.day || '-', l.start || '-', l.end || '-', l.periods, l.groupNames.join(', '), l.subjectId, l.subjectName, l.category || '-', l.teacherNames.join(', '), l.teacherPositions.join(', '), l.roomName || '-', l.roomType || '-', notes.join(', ')];
}

export function download(filename, data, mime) {
  const blob = data instanceof Blob ? data : new Blob([data], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** แถวคาบเรียนที่เกี่ยวข้องกับตารางที่เลือก */
export function lessonsForSelection(result, sel) {
  if (!sel || !sel.partial) return result.lessons;
  return result.lessons.filter((l) => l.groupIds.some((g) => sel.groups.includes(g)) || l.teacherIds.some((t) => sel.teachers.includes(t)) || (l.roomId && sel.rooms.includes(l.roomId)));
}

function selSuffix(sel) {
  if (!sel || !sel.partial) return '';
  const ids = [...sel.groups, ...sel.teachers, ...sel.rooms];
  const safe = ids.map((x) => String(x).replace(/[^A-Za-z0-9_-]/g, '')).filter(Boolean);
  return ids.length <= 3 && safe.length === ids.length ? `-${safe.join('-')}` : `-selected${ids.length}`;
}

export function fileBaseName(result, sel) {
  const term = String(result?.term || '').replace(/[\\/]/g, '-');
  const d = new Date();
  const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;
  return `timetable${term ? `-${term}` : ''}${selSuffix(sel)}-${stamp}`;
}

/** CSV: รายการคาบทั้งหมด หนึ่งแถวต่อหนึ่งคาบเรียน */
export function exportCSV(result, sel) {
  const rows = [LESSON_HEADERS, ...lessonsForSelection(result, sel).map(lessonRow)];
  download(`${fileBaseName(result, sel)}.csv`, toCSV(rows), 'text/csv;charset=utf-8');
}

export function exportJSON(dataset, result, verification, sel) {
  const partial = sel && sel.partial;
  const out = partial ? { ...result, lessons: lessonsForSelection(result, sel) } : result;
  const payload = { app: 'auto-timetable', version: 1, exportedAt: new Date().toISOString(), selection: partial ? { groups: sel.groups, teachers: sel.teachers, rooms: sel.rooms } : 'all', dataset, result: out, verification };
  download(`${fileBaseName(result, sel)}.json`, JSON.stringify(payload, null, 2), 'application/json');
}

function gridSheet(result, view, id, title, subtitle) {
  const grid = buildGrid(result, view, id);
  const cols = grid.columns;
  const rows = [];
  const merges = [];
  const lastCol = indexToCol(cols.length);
  rows.push([{ v: title, s: XS.title }]);
  merges.push(`A1:${lastCol}1`);
  rows.push([{ v: subtitle, s: XS.subtitle }]);
  merges.push(`A2:${lastCol}2`);
  rows.push([]);
  rows.push([{ v: 'วัน / เวลา', s: XS.header }, ...cols.map((c) => ({ v: c.type === 'break' ? c.label : `คาบ ${c.number}\n${c.start}-${c.end}`, s: c.type === 'break' ? XS.lunch : XS.header }))]);
  grid.rows.forEach((r) => {
    const rowIdx = rows.length + 1;
    const line = [{ v: r.day, s: XS.header }];
    for (let i = 0; i < cols.length; i += 1) line.push({ v: '', s: XS.cell });
    for (const cell of r.cells) {
      const ci = cell.col + 1;
      if (cell.type === 'break') line[ci] = { v: '', s: XS.lunch };
      else if (cell.type === 'lesson') {
        line[ci] = { v: cellLines(cell.lessons[0], view, id).join('\n'), s: XS.center };
        if (cell.span > 1) merges.push(`${indexToCol(ci)}${rowIdx}:${indexToCol(ci + cell.span - 1)}${rowIdx}`);
      }
    }
    rows.push(line);
  });
  const heights = rows.map((_, i) => (i >= 4 ? 78 : i === 3 ? 34 : undefined));
  return { rows, merges, heights, cols: [14, ...cols.map((c) => (c.type === 'break' ? 6 : 17))], landscape: true };
}

/** Excel: สรุป รายการคาบ ตารางแต่ละกลุ่ม ครู ห้อง และภาระงาน */
export function exportXLSX(dataset, result, verification, sel) {
  const sheets = [];
  const pick = (list, key) => (sel ? list.filter((x) => sel[key].includes(x.id)) : list);
  const term = result.term || dataset.settings.term;
  const hard = verification.checks.filter((c) => c.type === 'hard');
  const soft = verification.checks.filter((c) => c.type === 'soft');
  if (!sel || sel.summary) sheets.push({
    name: 'สรุปผล',
    cols: [34, 16, 80],
    rows: [
      [{ v: `ผลการจัดตารางสอน ภาคเรียนที่ ${term}`, s: XS.title }],
      [{ v: `สร้างเมื่อ ${new Date(result.createdAt).toLocaleString('th-TH')}  ใช้เวลา ${(result.meta.elapsedMs / 1000).toFixed(1)} วินาที  คะแนนโทษ ${result.score.total} (0 = ดีที่สุด)`, s: XS.subtitle }],
      [],
      [{ v: 'เงื่อนไข', s: XS.header }, { v: 'ผล', s: XS.header }, { v: 'รายละเอียด', s: XS.header }],
      ...verification.checks.map((c) => [{ v: `${c.type === 'hard' ? '[ต้องเป็นไปตาม] ' : '[ถ้าเป็นไปได้] '}${c.label}`, s: XS.cell }, { v: c.ok ? 'ผ่าน' : 'ไม่ผ่าน', s: c.ok ? XS.ok : XS.bad }, { v: c.detail.join('\n'), s: XS.cell }]),
      [],
      [{ v: `สรุป: เงื่อนไขบังคับผ่าน ${hard.filter((c) => c.ok).length}/${hard.length} ข้อ, เงื่อนไขที่ควรทำผ่าน ${soft.filter((c) => c.ok).length}/${soft.length} ข้อ`, s: XS.subtitle }],
    ],
    merges: ['A1:C1', 'A2:C2'],
  });
  if (!sel || sel.summary) sheets.push({
    name: 'ภาระงานสอน',
    freeze: 1,
    cols: [22, 16, 14, 10, 12, ...result.timeModel.days.map(() => 10), 50, 30, 14],
    rows: [
      ['ครูผู้สอน', 'ตำแหน่ง', 'แผนก', 'ชั่วโมงรวม', 'ช่วงที่กำหนด', ...result.timeModel.days, 'วิชาที่สอน', 'กลุ่มที่สอน', 'สถานะ'].map((v) => ({ v, s: XS.header })),
      ...verification.teacherSummary.map((t) => [t.name, t.position, t.department, t.hours, `${t.minHours}-${t.maxHours}`, ...t.perDay, t.subjects.join(', '), t.groups.join(', '), t.status].map((v, i, arr) => ({ v, s: i === arr.length - 1 ? (t.status === 'ผ่าน' ? XS.ok : XS.bad) : XS.cell }))),
    ],
  });
  sheets.push({
    name: sel && sel.partial ? 'รายการคาบ' : 'รายการคาบทั้งหมด',
    freeze: 1,
    cols: [7, 11, 10, 10, 9, 18, 10, 34, 16, 26, 22, 26, 14, 20],
    rows: [LESSON_HEADERS.map((v) => ({ v, s: XS.header })), ...lessonsForSelection(result, sel).map((l, i) => lessonRow(l, i).map((v) => ({ v, s: XS.cell })))],
  });
  for (const g of pick(dataset.groups, 'groups')) {
    const gs = verification.groupSummary.find((x) => x.id === g.id);
    sheets.push({ name: `กลุ่ม ${g.name}`, ...gridSheet(result, 'group', g.id, `ตารางเรียน กลุ่ม ${g.name} ภาคเรียนที่ ${term}`, `ครูที่ปรึกษา ${gs?.advisor || '-'}  นักเรียน ${g.students || '-'} คน  เรียน ${gs?.hours || 0} คาบ/สัปดาห์`) });
  }
  for (const t of pick(dataset.teachers, 'teachers')) {
    const ts = verification.teacherSummary.find((x) => x.id === t.id);
    sheets.push({ name: `ครู ${t.name}`, ...gridSheet(result, 'teacher', t.id, `ตารางสอน ${t.name} (${t.position || '-'}) ภาคเรียนที่ ${term}`, `แผนก ${t.department || '-'}  ชั่วโมงสอน ${ts?.hours || 0} ชม./สัปดาห์ (กำหนด ${t.minHours}-${t.maxHours})`) });
  }
  for (const r of pick(dataset.rooms, 'rooms')) {
    const rs = verification.roomSummary.find((x) => x.id === r.id);
    sheets.push({ name: `ห้อง ${r.name}`, ...gridSheet(result, 'room', r.id, `ตารางการใช้ห้อง ${r.name} ภาคเรียนที่ ${term}`, `ประเภท ${r.type || '-'}  ใช้งาน ${rs?.hours || 0} คาบ (${rs?.usage || 0}%)`) });
  }
  const bytes = writeXlsx(sheets);
  download(`${fileBaseName(result, sel)}.xlsx`, bytes, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
}

export async function exportPDF(dataset, result, verification, sel, onProgress) {
  const { renderPdfPages } = await import('./pdf-render.js');
  const { imagesToPdf } = await import('./pdf-write.js');
  const pages = await renderPdfPages(dataset, result, verification, sel, onProgress);
  const bytes = imagesToPdf(pages, { title: `ตารางสอน ภาคเรียนที่ ${result.term || ''}` });
  download(`${fileBaseName(result, sel)}.pdf`, bytes, 'application/pdf');
  return pages.length;
}

// ---------- แม่แบบข้อมูลนำเข้า ----------

function cellValue(field, value) {
  if (value === undefined || value === null) return '';
  if (field.type === 'times') return Array.isArray(value) ? formatTimeRanges(value) : String(value);
  if (field.type === 'list') return Array.isArray(value) ? value.join(';') : String(value);
  if (field.type === 'bool') return typeof value === 'boolean' ? (value ? 'ใช่' : 'ไม่') : String(value);
  return String(value);
}

/** แปลงชุดข้อมูลเป็นแถวของแต่ละตาราง (ใช้ทำแม่แบบหรือสำรองข้อมูล) */
export function datasetToTables(dataset) {
  const out = {};
  for (const t of TABLES) {
    out[t.key] = [t.fields.map((f) => f.label), ...(dataset[t.key] || []).map((row) => t.fields.map((f) => cellValue(f, row[f.key])))];
  }
  out.settings = [['ชื่อการตั้งค่า', 'ค่า'], ...SETTINGS_FIELDS.map((f) => [f.label, cellValue(f, dataset.settings?.[f.key])])];
  return out;
}

export function exportTemplateCSV(dataset) {
  const tables = datasetToTables(dataset);
  const rows = [];
  rows.push(['[ตั้งค่า]']);
  rows.push(...tables.settings);
  for (const t of TABLES) {
    rows.push([]);
    rows.push([`[${t.label}]`]);
    rows.push(...tables[t.key]);
  }
  download('timetable-template.csv', toCSV(rows), 'text/csv;charset=utf-8');
}

export function exportTemplateXLSX(dataset) {
  const tables = datasetToTables(dataset);
  const help = [
    [{ v: 'วิธีกรอกข้อมูลนำเข้า', s: XS.title }],
    [],
    [{ v: 'ชีต', s: XS.header }, { v: 'คอลัมน์', s: XS.header }, { v: 'คำอธิบาย', s: XS.header }],
  ];
  for (const t of TABLES) for (const f of t.fields) help.push([{ v: t.label, s: XS.cell }, { v: f.label + (f.required ? ' (จำเป็น)' : ''), s: XS.cell }, { v: f.hint || (f.example ? `ตัวอย่าง: ${f.example}` : '-'), s: XS.cell }]);
  help.push([], [{ v: 'หมายเหตุ: ห้ามเปลี่ยนชื่อชีตและหัวคอลัมน์ แต่สลับลำดับคอลัมน์ได้ ข้อมูลหลายค่าคั่นด้วยเครื่องหมาย ;', s: XS.subtitle }]);
  const sheets = [
    { name: 'ตั้งค่า', rows: tables.settings.map((r, i) => r.map((v) => ({ v, s: i === 0 ? XS.header : XS.cell }))), cols: [28, 40] },
    ...TABLES.map((t) => ({ name: t.label, freeze: 1, rows: tables[t.key].map((r, i) => r.map((v) => ({ v, s: i === 0 ? XS.header : XS.cell }))), cols: t.fields.map((f) => Math.max(12, Math.min(40, f.label.length * 1.6 + 4))) })),
    { name: 'คำอธิบาย', rows: help, cols: [16, 30, 70], merges: ['A1:C1'] },
  ];
  download('timetable-template.xlsx', writeXlsx(sheets), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
}

export function exportTemplateJSON(dataset) {
  download('timetable-template.json', JSON.stringify(dataset, null, 2), 'application/json');
}

/** ข้อความแม่แบบสำหรับทำ PDF: วางใน Word แล้วบันทึกเป็น PDF */
export function exportTemplatePdfText(dataset) {
  const tables = datasetToTables(dataset);
  const lines = ['แม่แบบข้อมูลสำหรับสร้างไฟล์ PDF', 'วิธีใช้: คัดลอกข้อความทั้งหมดไปวางใน Word หรือ Google Docs แก้ไขข้อมูล แล้วบันทึกเป็น PDF', 'แต่ละคอลัมน์คั่นด้วยเครื่องหมาย | และบรรทัดชื่อตารางอยู่ในวงเล็บเหลี่ยม', ''];
  lines.push('[ตั้งค่า]');
  tables.settings.forEach((r) => lines.push(r.join(' | ')));
  for (const t of TABLES) {
    lines.push('', `[${t.label}]`);
    tables[t.key].forEach((r) => lines.push(r.map((c) => c || '-').join(' | ')));
  }
  download('timetable-template-for-pdf.txt', '﻿' + lines.join('\r\n'), 'text/plain;charset=utf-8');
}
