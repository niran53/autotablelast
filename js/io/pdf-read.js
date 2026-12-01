// อ่านข้อความจาก PDF ด้วย pdf.js (เก็บไว้ในโฟลเดอร์ vendor/pdfjs ไม่ต้องโหลดจากอินเทอร์เน็ต)
// แปลงตำแหน่งตัวอักษรเป็นบรรทัด และใส่ | ระหว่างคอลัมน์ที่อยู่ห่างกัน เพื่อให้อ่านเป็นตารางได้

import { detectTable, findTableByName } from '../core/schema.js';

let pdfjsPromise = null;

// ฟอนต์ไทยหลายตัวเก็บวรรณยุกต์/สระที่ปรับตำแหน่งไว้ในรหัสพิเศษ (U+F700-F71A) แปลงกลับเป็นอักษรไทยปกติ
const THAI_PUA = {
  0xf700: 0x0e10, 0xf701: 0x0e34, 0xf702: 0x0e35, 0xf703: 0x0e36, 0xf704: 0x0e37,
  0xf705: 0x0e48, 0xf706: 0x0e49, 0xf707: 0x0e4a, 0xf708: 0x0e4b, 0xf709: 0x0e4c,
  0xf70a: 0x0e48, 0xf70b: 0x0e49, 0xf70c: 0x0e4a, 0xf70d: 0x0e4b, 0xf70e: 0x0e4c,
  0xf70f: 0x0e0d, 0xf710: 0x0e31, 0xf711: 0x0e4d, 0xf712: 0x0e47, 0xf713: 0x0e48,
  0xf714: 0x0e49, 0xf715: 0x0e4a, 0xf716: 0x0e4b, 0xf717: 0x0e4c, 0xf718: 0x0e38,
  0xf719: 0x0e39, 0xf71a: 0x0e3a,
};

export function fixThaiText(text) {
  let s = '';
  for (const ch of String(text)) {
    const c = ch.codePointAt(0);
    s += THAI_PUA[c] ? String.fromCodePoint(THAI_PUA[c]) : ch;
  }
  return s
    .replace(/([\u0E48-\u0E4C])([\u0E31\u0E34-\u0E3A\u0E47])/g, '$2$1') // วรรณยุกต์ต้องอยู่หลังสระบน/ล่าง
    .replace(/\u0E4D([\u0E48-\u0E4B])\u0E32/g, '$1\u0E33') // ํ + วรรณยุกต์ + า = วรรณยุกต์ + ำ
    .replace(/\u0E4D\u0E32/g, '\u0E33') // ํ + า = ำ
    .replace(/([\u0E48-\u0E4B])\u0E33/g, '\u0E33$1')
    .replace(/\u0E33([\u0E48-\u0E4B])/g, '$1\u0E33');
}

function loadPdfJs() {
  if (!pdfjsPromise) {
    const base = new URL('../../vendor/pdfjs/', import.meta.url);
    pdfjsPromise = import(new URL('pdf.min.mjs', base).href).then((lib) => {
      lib.GlobalWorkerOptions.workerSrc = new URL('pdf.worker.min.mjs', base).href;
      return lib;
    });
  }
  return pdfjsPromise;
}

/** คืนรายการบรรทัดข้อความ (string[]) จากทุกหน้าของ PDF */
export async function readPdfLines(buffer) {
  const pdfjs = await loadPdfJs();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buffer).slice(), isEvalSupported: false }).promise;
  const rowsOut = [];
  for (let n = 1; n <= doc.numPages; n += 1) {
    const page = await doc.getPage(n);
    const content = await page.getTextContent();
    const items = content.items
      .filter((it) => typeof it.str === 'string' && it.str.length)
      .map((it) => ({ str: it.str, x: it.transform[4], y: it.transform[5], w: it.width || 0, h: Math.abs(it.transform[3]) || 10 }));
    // จัดกลุ่มตามแนวบรรทัด
    items.sort((a, b) => b.y - a.y || a.x - b.x);
    const rows = [];
    for (const it of items) {
      const row = rows.find((r) => Math.abs(r.y - it.y) <= Math.max(2, it.h * 0.35));
      if (row) row.items.push(it);
      else rows.push({ y: it.y, items: [it] });
    }
    rows.sort((a, b) => b.y - a.y);
    for (const r of rows) {
      r.items.sort((a, b) => a.x - b.x);
      // รวมตัวอักษรที่อยู่ติดกันเป็นช่อง (segment) แยกช่องเมื่อมีระยะห่างมาก
      const segs = [];
      let cur = null;
      let prevEnd = null;
      for (const it of r.items) {
        // ช่องว่างที่ pdf.js แทรกให้ ไม่ใช้ตำแหน่งนี้ แต่ใช้ระยะห่างจริงระหว่างข้อความแทน
        if (/^\s+$/.test(it.str)) continue;
        const gap = prevEnd === null ? 0 : it.x - prevEnd;
        if (!cur || gap > it.h * 1.6) {
          cur = { text: it.str, x: it.x };
          segs.push(cur);
        } else {
          if (gap > it.h * 0.2 && !/\s$/.test(cur.text) && !/^\s/.test(it.str)) cur.text += ' ';
          cur.text += it.str;
        }
        prevEnd = it.x + it.w;
      }
      const clean = segs.map((sg) => ({ text: fixThaiText(sg.text).replace(/\s+/g, ' ').trim(), x: sg.x })).filter((sg) => sg.text);
      if (clean.length) rowsOut.push(clean);
    }
  }
  // จัดคอลัมน์ตามตำแหน่งหัวตาราง เพื่อรองรับช่องว่างในตาราง (เช่น PDF ที่ส่งออกจาก Excel)
  const lines = [];
  let anchors = null;
  for (const segs of rowsOut) {
    const texts = segs.map((sg) => sg.text);
    const joined = texts.join(' | ');
    if (texts.length === 1 && findTableByName(texts[0].replace(/^[#\[]+|[\]:]+$/g, ''))) {
      anchors = null;
      lines.push(texts[0]);
      continue;
    }
    if (texts.some((t) => t.includes('|'))) {
      anchors = null;
      lines.push(texts.join(' '));
      continue;
    }
    if (texts.length >= 3 && detectTable(texts)) {
      anchors = segs.map((sg) => sg.x);
      lines.push(joined);
      continue;
    }
    if (anchors && texts.length > 1) {
      const cells = new Array(anchors.length).fill('');
      for (const sg of segs) {
        let idx = 0;
        for (let i = 0; i < anchors.length; i += 1) if (anchors[i] <= sg.x + 4) idx = i;
        cells[idx] = cells[idx] ? `${cells[idx]} ${sg.text}` : sg.text;
      }
      lines.push(cells.join(' | '));
      continue;
    }
    lines.push(joined);
  }
  return lines;
}
