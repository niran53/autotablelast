// นำเข้าข้อมูลจากไฟล์ CSV, Excel (.xlsx), JSON และ PDF
import { TABLES, SETTINGS_FIELDS, SETTINGS_TABLE, detectTable, findTableByName, matchField, normKey } from '../core/schema.js';
import { parseCSV } from './csv.js';
import { readXlsx } from './xlsx.js';

export const ACCEPT = '.csv,.xlsx,.json,.pdf,.txt';

function isBlank(row) {
  return !row || row.every((c) => String(c ?? '').trim() === '');
}

function sectionMarker(row) {
  const cells = row.map((c) => String(c ?? '').trim()).filter(Boolean);
  if (cells.length !== 1) return null;
  const text = cells[0].replace(/^[#\[]+|[\]:]+$/g, '').replace(/^ตาราง\s*/, '').trim();
  return findTableByName(text);
}

function rowToObject(table, header, row) {
  const obj = {};
  header.forEach((f, i) => {
    if (!f) return;
    const v = String(row[i] ?? '').trim();
    if (v !== '' && v !== '-') obj[f.key] = v;
  });
  return obj;
}

function settingsFromRows(rows) {
  const out = {};
  for (const r of rows) {
    const key = String(r[0] ?? '').trim();
    const val = String(r[1] ?? '').trim();
    if (!key) continue;
    const f = SETTINGS_FIELDS.find((x) => normKey(x.key) === normKey(key) || normKey(x.label) === normKey(key));
    if (f && val !== '') out[f.key] = val;
  }
  return out;
}

/** แปลงแถวข้อมูล (string[][]) เป็นชุดข้อมูล รองรับหลายตารางในไฟล์เดียวโดยคั่นด้วยบรรทัดชื่อตาราง เช่น [ครูผู้สอน] */
export function rowsToDataset(rows, hintTable = null) {
  const out = {};
  const notes = [];
  let cur = hintTable ? { table: hintTable, header: null, rows: [] } : null;
  const sections = [];
  if (cur) sections.push(cur);
  for (const row of rows) {
    if (isBlank(row)) continue;
    const marker = sectionMarker(row);
    if (marker) {
      cur = { table: marker, header: null, rows: [] };
      sections.push(cur);
      continue;
    }
    if (cur && cur.table === SETTINGS_TABLE) {
      cur.rows.push(row);
      continue;
    }
    if (!cur || !cur.header) {
      const t = cur ? cur.table : detectTable(row);
      if (t && t !== SETTINGS_TABLE) {
        const header = row.map((h) => matchField(t, h));
        if (header.filter(Boolean).length >= 2) {
          if (!cur) {
            cur = { table: t, header, rows: [] };
            sections.push(cur);
          } else cur.header = header;
          continue;
        }
      }
      if (!cur) continue; // ข้อความนำหน้า เช่น ชื่อเอกสาร
      continue;
    }
    // พบหัวตารางของตารางอื่นกลางทาง
    const other = detectTable(row);
    if (other && other !== cur.table && row.filter((h) => matchField(other, h)).length >= 3) {
      cur = { table: other, header: row.map((h) => matchField(other, h)), rows: [] };
      sections.push(cur);
      continue;
    }
    cur.rows.push(row);
  }
  for (const s of sections) {
    if (s.table === SETTINGS_TABLE) {
      out.settings = { ...(out.settings || {}), ...settingsFromRows(s.rows) };
      continue;
    }
    if (!s.header) continue;
    const objs = s.rows.map((r) => rowToObject(s.table, s.header, r)).filter((o) => Object.keys(o).length > 0);
    out[s.table.key] = [...(out[s.table.key] || []), ...objs];
    const unknown = s.header.filter((h) => !h).length;
    if (unknown) notes.push(`ตาราง${s.table.label}: มี ${unknown} คอลัมน์ที่ระบบไม่รู้จักและไม่ได้นำเข้า`);
  }
  return { data: out, notes };
}

function objectsToTable(table, list) {
  return list.map((o) => {
    const out = {};
    for (const [k, v] of Object.entries(o || {})) {
      const f = matchField(table, k);
      if (f) out[f.key] = Array.isArray(v) || typeof v === 'object' ? v : String(v ?? '');
    }
    return out;
  });
}

/** อ่าน JSON: รองรับไฟล์ที่ส่งออกจากระบบนี้, ชุดข้อมูลตรง ๆ, หรือชื่อตารางภาษาไทย */
export function jsonToDataset(json) {
  const notes = [];
  let src = json;
  let result = null;
  if (src && src.dataset) {
    result = src.result || null;
    src = src.dataset;
  }
  const out = {};
  if (Array.isArray(src)) {
    const keys = Object.keys(src[0] || {});
    const t = detectTable(keys);
    if (!t) throw new Error('ไม่สามารถระบุได้ว่าข้อมูล JSON เป็นตารางใด');
    out[t.key] = objectsToTable(t, src);
    return { data: out, notes, result };
  }
  for (const [k, v] of Object.entries(src || {})) {
    const t = findTableByName(k);
    if (!t) {
      if (!['result', 'meta', 'app', 'version', 'exportedAt', 'verification'].includes(k)) notes.push(`ไม่รู้จักหัวข้อ "${k}" ในไฟล์ JSON`);
      continue;
    }
    if (t === SETTINGS_TABLE) {
      const s = {};
      for (const [sk, sv] of Object.entries(v || {})) {
        const f = SETTINGS_FIELDS.find((x) => normKey(x.key) === normKey(sk) || normKey(x.label) === normKey(sk));
        if (f) s[f.key] = sv;
      }
      out.settings = s;
    } else if (Array.isArray(v)) out[t.key] = objectsToTable(t, v);
  }
  return { data: out, notes, result };
}

function splitPdfLine(line) {
  if (line.includes('|')) return line.split('|').map((c) => c.trim());
  if (line.includes('\t')) return line.split('\t').map((c) => c.trim());
  if (/\s{2,}/.test(line)) return line.split(/\s{2,}/).map((c) => c.trim());
  return [line.trim()];
}

function extOf(name) {
  const m = /\.([a-z0-9]+)$/i.exec(name || '');
  return m ? m[1].toLowerCase() : '';
}

/** อ่านไฟล์เดียว คืน { data, notes, format, result } */
export async function importFile(file) {
  const ext = extOf(file.name);
  if (ext === 'json') {
    const text = await file.text();
    let json;
    try {
      json = JSON.parse(text.replace(/^﻿/, ''));
    } catch (e) {
      throw new Error(`ไฟล์ JSON ไม่ถูกต้อง: ${e.message}`);
    }
    return { ...jsonToDataset(json), format: 'JSON' };
  }
  if (ext === 'csv') {
    const r = rowsToDataset(parseCSV(await file.text()));
    return { ...r, format: 'CSV' };
  }
  if (ext === 'txt') {
    const lines = (await file.text()).replace(/^\uFEFF/, '').split(/\r?\n/);
    const r = rowsToDataset(lines.map(splitPdfLine));
    return { ...r, format: 'TXT' };
  }
  if (ext === 'xlsx' || ext === 'xlsm') {
    const sheets = await readXlsx(await file.arrayBuffer());
    const data = {};
    const notes = [];
    for (const sh of sheets) {
      if (['คำอธิบาย', 'วิธีใช้', 'อ่านก่อน', 'readme'].includes(normKey(sh.name))) continue;
      const hint = findTableByName(sh.name);
      const r = rowsToDataset(sh.rows, hint || null);
      for (const [k, v] of Object.entries(r.data)) {
        if (k === 'settings') data.settings = { ...(data.settings || {}), ...v };
        else data[k] = [...(data[k] || []), ...v];
      }
      r.notes.forEach((n) => notes.push(`ชีต ${sh.name}: ${n}`));
    }
    return { data, notes, format: 'Excel' };
  }
  if (ext === 'xls') throw new Error('ไฟล์ .xls (Excel รุ่นเก่า) ไม่รองรับ กรุณาเปิดใน Excel แล้วบันทึกเป็น .xlsx');
  if (ext === 'pdf') {
    const { readPdfLines } = await import('./pdf-read.js');
    const lines = await readPdfLines(await file.arrayBuffer());
    if (!lines.length) throw new Error('ไม่พบข้อความใน PDF (ไฟล์อาจเป็นภาพสแกน ซึ่งระบบอ่านไม่ได้)');
    const r = rowsToDataset(lines.map(splitPdfLine));
    if (!Object.keys(r.data).length) r.notes.push('อ่านข้อความได้แต่ไม่พบตารางตามแม่แบบ โปรดตรวจว่าแต่ละคอลัมน์คั่นด้วยเครื่องหมาย | หรืออยู่ในรูปตาราง');
    return { ...r, format: 'PDF' };
  }
  throw new Error(`ไม่รองรับไฟล์นามสกุล .${ext || '?'} (รองรับ CSV, XLSX, JSON, PDF)`);
}

/** อ่านหลายไฟล์พร้อมกันแล้วรวมผล */
export async function importFiles(files) {
  const merged = {};
  const reports = [];
  let result = null;
  for (const f of files) {
    try {
      const r = await importFile(f);
      const counts = {};
      for (const [k, v] of Object.entries(r.data)) {
        if (k === 'settings') {
          merged.settings = { ...(merged.settings || {}), ...v };
          counts.settings = Object.keys(v).length;
        } else {
          merged[k] = [...(merged[k] || []), ...v];
          counts[k] = v.length;
        }
      }
      if (r.result) result = r.result;
      reports.push({ file: f.name, size: f.size, format: r.format, ok: true, counts, notes: r.notes || [] });
    } catch (e) {
      reports.push({ file: f.name, size: f.size, ok: false, error: e.message || String(e), counts: {}, notes: [] });
    }
  }
  return { data: merged, reports, result };
}

export function tableLabel(key) {
  if (key === 'settings') return 'ตั้งค่า';
  return TABLES.find((t) => t.key === key)?.label || key;
}
