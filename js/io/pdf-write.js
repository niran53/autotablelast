// สร้างไฟล์ PDF จากภาพหน้ากระดาษ (JPEG) โดยไม่พึ่งไลบรารีภายนอก
// ภาพแต่ละหน้าวาดด้วย Canvas ของเบราว์เซอร์ จึงแสดงภาษาไทยได้ถูกต้องทุกสระและวรรณยุกต์

function utf16Hex(str) {
  let hex = 'FEFF';
  for (const ch of String(str)) {
    const code = ch.codePointAt(0);
    if (code > 0xffff) {
      const c = code - 0x10000;
      hex += (0xd800 + (c >> 10)).toString(16).padStart(4, '0') + (0xdc00 + (c & 0x3ff)).toString(16).padStart(4, '0');
    } else hex += code.toString(16).padStart(4, '0');
  }
  return `<${hex.toUpperCase()}>`;
}

/**
 * pages: [{ jpeg: Uint8Array, width, height }] ขนาดเป็นพิกเซลของภาพ
 * pageSize: ขนาดหน้ากระดาษเป็น point (ค่าเริ่มต้น A4 แนวนอน)
 */
export function imagesToPdf(pages, { title = 'ตารางสอน', pageW = 841.89, pageH = 595.28 } = {}) {
  const enc = new TextEncoder();
  const chunks = [];
  const offsets = [];
  let length = 0;
  const push = (data) => {
    const b = typeof data === 'string' ? enc.encode(data) : data;
    chunks.push(b);
    length += b.length;
  };
  const obj = (n, body) => {
    offsets[n] = length;
    push(`${n} 0 obj\n`);
    if (Array.isArray(body)) body.forEach(push);
    else push(body);
    push('\nendobj\n');
  };

  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  const n = pages.length;
  // หมายเลขวัตถุ: 1 catalog, 2 pages, 3 info, จากนั้นหน้าละ 3 วัตถุ (page, content, image)
  const pageObj = (i) => 4 + i * 3;
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Count ${n} /Kids [${pages.map((_, i) => `${pageObj(i)} 0 R`).join(' ')}] >>`);
  obj(3, `<< /Title ${utf16Hex(title)} /Producer (Auto Timetable) /CreationDate (D:${new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)}) >>`);
  pages.forEach((pg, i) => {
    const p = pageObj(i);
    // ย่อภาพให้พอดีหน้ากระดาษโดยรักษาสัดส่วน
    const scale = Math.min(pageW / pg.width, pageH / pg.height);
    const w = pg.width * scale;
    const h = pg.height * scale;
    const x = (pageW - w) / 2;
    const y = (pageH - h) / 2;
    const content = `q ${w.toFixed(2)} 0 0 ${h.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)} cm /Im${i} Do Q`;
    obj(p, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] /Resources << /XObject << /Im${i} ${p + 2} 0 R >> >> /Contents ${p + 1} 0 R >>`);
    obj(p + 1, `<< /Length ${enc.encode(content).length} >>\nstream\n${content}\nendstream`);
    obj(p + 2, [`<< /Type /XObject /Subtype /Image /Width ${pg.width} /Height ${pg.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${pg.jpeg.length} >>\nstream\n`, pg.jpeg, '\nendstream']);
  });
  const total = 3 + n * 3;
  const xref = length;
  let x = `xref\n0 ${total + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= total; i += 1) x += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  push(x);
  push(`trailer\n<< /Size ${total + 1} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF`);
  const out = new Uint8Array(length);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.length;
  }
  return out;
}
