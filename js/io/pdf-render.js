// วาดหน้ากระดาษ A4 แนวนอนด้วย Canvas สำหรับส่งออก PDF
import { buildGrid, cellLines, categoryClass } from '../core/grid.js';

const W = 1754; // A4 แนวนอนที่ 150 dpi
const H = 1240;
const M = 70;
const FONT = '"IBM Plex Sans Thai", "Noto Sans Thai", "Leelawadee UI", Tahoma, sans-serif';
const C = {
  ink: '#1d2a35',
  muted: '#5b6874',
  line: '#c9d1d9',
  head: '#2f6f8f',
  headInk: '#ffffff',
  soft: '#f3f5f7',
  'cat-vocational': '#e4f0f6',
  'cat-general': '#eef3e6',
  'cat-activity': '#f8eedd',
  'cat-other': '#efeaf6',
  okBg: '#e3f4ea',
  okInk: '#1f6a43',
  badBg: '#fbe6e4',
  badInk: '#9b2c22',
};

const segmenter = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('th', { granularity: 'word' }) : null;

function words(text) {
  if (segmenter) return [...segmenter.segment(String(text))].map((s) => s.segment);
  return String(text).split(/(\s+)/);
}

function wrap(ctx, text, maxW) {
  const str = String(text ?? '');
  if (str.includes('\n')) return str.split('\n').flatMap((part) => wrap(ctx, part, maxW));
  const lines = [];
  let line = '';
  for (const w of words(text)) {
    const test = line + w;
    if (ctx.measureText(test).width <= maxW || !line) {
      if (ctx.measureText(test).width > maxW && !line) {
        // คำเดียวยาวเกิน ตัดทีละตัวอักษร
        let part = '';
        for (const ch of w) {
          if (ctx.measureText(part + ch).width > maxW && part) {
            lines.push(part);
            part = ch;
          } else part += ch;
        }
        line = part;
      } else line = test;
    } else {
      lines.push(line.trim());
      line = w.trimStart();
    }
  }
  if (line.trim()) lines.push(line.trim());
  return lines;
}

function newPage() {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = 'top';
  return { canvas, ctx };
}

function header(ctx, title, subtitle, term) {
  ctx.fillStyle = C.ink;
  ctx.font = `600 34px ${FONT}`;
  ctx.fillText(title, M, M - 10);
  ctx.font = `400 20px ${FONT}`;
  ctx.fillStyle = C.muted;
  if (subtitle) ctx.fillText(subtitle, M, M + 36);
  if (term) {
    const t = `ภาคเรียนที่ ${term}`;
    ctx.font = `500 20px ${FONT}`;
    ctx.fillText(t, W - M - ctx.measureText(t).width, M - 2);
  }
  ctx.strokeStyle = C.head;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(M, M + 72);
  ctx.lineTo(W - M, M + 72);
  ctx.stroke();
  return M + 92;
}

function footer(ctx, page, total, stamp) {
  ctx.font = `400 16px ${FONT}`;
  ctx.fillStyle = C.muted;
  ctx.fillText(`สร้างโดยระบบจัดตารางสอนอัตโนมัติ  ${stamp}`, M, H - M + 20);
  const t = `หน้า ${page} / ${total}`;
  ctx.fillText(t, W - M - ctx.measureText(t).width, H - M + 20);
}

function drawGrid(ctx, result, view, id, top) {
  const grid = buildGrid(result, view, id);
  const cols = grid.columns;
  const dayW = 150;
  const breakW = 56;
  const periodCols = cols.filter((c) => c.type === 'period').length;
  const avail = W - 2 * M - dayW - breakW * (cols.length - periodCols);
  const pw = avail / periodCols;
  const xs = [M + dayW];
  cols.forEach((c) => xs.push(xs[xs.length - 1] + (c.type === 'break' ? breakW : pw)));
  const headH = 70;
  const bottom = H - M - 40;
  const rowH = Math.min(150, (bottom - top - headH) / grid.rows.length);

  // หัวตาราง
  ctx.fillStyle = C.head;
  ctx.fillRect(M, top, W - 2 * M, headH);
  ctx.fillStyle = C.headInk;
  ctx.font = `600 20px ${FONT}`;
  ctx.fillText('วัน / เวลา', M + 18, top + 24);
  cols.forEach((c, i) => {
    const x = xs[i];
    const w = xs[i + 1] - x;
    if (c.type === 'break') return;
    ctx.font = `600 18px ${FONT}`;
    const l1 = `คาบ ${c.number}`;
    ctx.fillText(l1, x + (w - ctx.measureText(l1).width) / 2, top + 12);
    ctx.font = `400 16px ${FONT}`;
    const l2 = `${c.start}-${c.end}`;
    ctx.fillText(l2, x + (w - ctx.measureText(l2).width) / 2, top + 40);
  });

  const gridBottom = top + headH + grid.rows.length * rowH;
  // รอบที่ 1: พื้นหลังแถว
  grid.rows.forEach((row, ri) => {
    const y = top + headH + ri * rowH;
    ctx.fillStyle = ri % 2 ? '#fafbfc' : '#ffffff';
    ctx.fillRect(M, y, W - 2 * M, rowH);
  });
  // รอบที่ 2: เส้นตาราง
  ctx.strokeStyle = C.line;
  ctx.lineWidth = 1;
  ctx.strokeRect(M, top, W - 2 * M, gridBottom - top);
  for (let r = 0; r <= grid.rows.length; r += 1) {
    ctx.beginPath();
    ctx.moveTo(M, top + headH + r * rowH);
    ctx.lineTo(W - M, top + headH + r * rowH);
    ctx.stroke();
  }
  xs.forEach((x) => {
    ctx.beginPath();
    ctx.moveTo(x, top);
    ctx.lineTo(x, gridBottom);
    ctx.stroke();
  });
  // รอบที่ 3: ช่องพักและคาบเรียน (วาดทับเส้น)
  grid.rows.forEach((row, ri) => {
    const y = top + headH + ri * rowH;
    ctx.fillStyle = C.ink;
    ctx.font = `600 22px ${FONT}`;
    ctx.fillText(row.day, M + 18, y + rowH / 2 - 12);
    for (const cell of row.cells) {
      const x = xs[cell.col];
      const w = xs[cell.col + cell.span] - x;
      if (cell.type === 'break') {
        ctx.fillStyle = C.soft;
        ctx.fillRect(x + 1, y + 1, w - 2, rowH - 1);
        continue;
      }
      if (cell.type === 'lesson') {
        const l = cell.lessons[0];
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x + 1, y + 1, w - 2, rowH - 2);
        ctx.fillStyle = C[categoryClass(l.category)] || C['cat-other'];
        ctx.fillRect(x + 4, y + 4, w - 8, rowH - 8);
        const lines = cellLines(l, view, id);
        let ty = y + 12;
        const maxW = w - 24;
        ctx.fillStyle = C.ink;
        ctx.font = `600 19px ${FONT}`;
        for (const t of wrap(ctx, lines[0], maxW).slice(0, 2)) {
          ctx.fillText(t, x + 12, ty);
          ty += 24;
        }
        ctx.font = `400 16px ${FONT}`;
        ctx.fillStyle = C.muted;
        for (const ln of lines.slice(1)) {
          for (const t of wrap(ctx, ln, maxW).slice(0, 2)) {
            if (ty + 20 > y + rowH - 6) break;
            ctx.fillText(t, x + 12, ty);
            ty += 21;
          }
        }
      }
    }
  });
  // ป้ายพักกลางวันแนวตั้ง
  cols.forEach((c, i) => {
    if (c.type !== 'break') return;
    const x = xs[i];
    const w = xs[i + 1] - x;
    ctx.save();
    ctx.translate(x + w / 2 + 9, top + headH + (gridBottom - top - headH) / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = C.muted;
    ctx.font = `500 18px ${FONT}`;
    ctx.fillText(c.label, -ctx.measureText(c.label).width / 2, -10);
    ctx.restore();
  });
  return gridBottom;
}

const TABLE = { lineH: 24, pad: 10 };

function tableWidths(widths) {
  const total = widths.reduce((a, b) => a + b, 0);
  const scale = (W - 2 * M) / total;
  return widths.map((w) => w * scale);
}

function rowHeight(ctx, cells, ws, isHead) {
  ctx.font = isHead ? `600 18px ${FONT}` : `400 17px ${FONT}`;
  const n = Math.max(1, ...cells.map((c, i) => wrap(ctx, String(c ?? ''), ws[i] - 2 * TABLE.pad).length));
  return n * TABLE.lineH + 2 * TABLE.pad;
}

/** แบ่งแถวของตารางเป็นหน้า ๆ ตามความสูงจริงของข้อความ */
function paginate(headers, rows, widths, top) {
  const { ctx } = newPage();
  const ws = tableWidths(widths);
  const limit = H - M - 40;
  const pages = [];
  let cur = [];
  let y = top + rowHeight(ctx, headers, ws, true);
  for (const r of rows) {
    const h = rowHeight(ctx, r.cells, ws, false);
    if (y + h > limit && cur.length) {
      pages.push(cur);
      cur = [];
      y = top + rowHeight(ctx, headers, ws, true);
    }
    cur.push(r);
    y += h;
  }
  if (cur.length || !pages.length) pages.push(cur);
  return pages;
}

function drawTable(ctx, top, headers, rows, widths) {
  const ws = tableWidths(widths);
  let y = top;
  const drawRow = (cells, isHead, style) => {
    const h = rowHeight(ctx, cells, ws, isHead);
    const wrapped = cells.map((c, i) => wrap(ctx, String(c ?? ''), ws[i] - 2 * TABLE.pad));
    ctx.fillStyle = isHead ? C.head : style === 'bad' ? C.badBg : '#ffffff';
    ctx.fillRect(M, y, W - 2 * M, h);
    let x = M;
    wrapped.forEach((lines, i) => {
      ctx.fillStyle = isHead ? C.headInk : style === 'bad' && i === 0 ? C.badInk : style === 'ok' && i === 0 && cells[0] === 'ผ่าน' ? C.okInk : C.ink;
      lines.forEach((t, k) => ctx.fillText(t, x + TABLE.pad, y + TABLE.pad + k * TABLE.lineH));
      ctx.strokeStyle = C.line;
      ctx.strokeRect(x, y, ws[i], h);
      x += ws[i];
    });
    y += h;
  };
  drawRow(headers, true);
  for (const r of rows) drawRow(r.cells, false, r.style);
  return y;
}

function toJpeg(canvas) {
  return new Promise((resolve) => {
    canvas.toBlob(
      async (blob) => {
        resolve({ jpeg: new Uint8Array(await blob.arrayBuffer()), width: canvas.width, height: canvas.height });
      },
      'image/jpeg',
      0.9,
    );
  });
}

/**
 * sel: { summary: bool, groups: [id], teachers: [id], rooms: [id] } เลือกเฉพาะตารางที่ต้องการ
 * onProgress(done, total)
 */
export async function renderPdfPages(dataset, result, verification, sel, onProgress = () => {}) {
  const sections = sel;
  if (document.fonts && document.fonts.ready) await document.fonts.ready;
  const jobs = [];
  const term = result.term || dataset.settings.term;
  const stamp = new Date(result.createdAt).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' });
  if (sections.summary) {
    const days = result.timeModel.days.map((d) => d.slice(0, 2)).join('/');
    const sumHeaders = ['ครูผู้สอน', 'ตำแหน่ง', 'แผนก', 'ชั่วโมง', 'กำหนด', `ชั่วโมงรายวัน (${days})`, 'วิชาที่สอน', 'สถานะ'];
    const sumWidths = [16, 12, 10, 7, 8, 16, 34, 10];
    const sumRows = verification.teacherSummary.filter((t) => !sel.teachers.length || sel.teachers.includes(t.id) || !sel.partial).map((t) => ({
      cells: [t.name, t.position || '-', t.department || '-', `${t.hours}`, `${t.minHours}-${t.maxHours}`, t.perDay.join(' / '), t.subjects.join(', ') || '-', t.status],
      style: t.status === 'ผ่าน' ? 'ok' : 'bad',
    }));
    const top = M + 92;
    for (const slice of paginate(sumHeaders, sumRows, sumWidths, top)) {
      jobs.push(async (ctx) => {
        const y = header(ctx, 'สรุปภาระงานสอน', `ครู ${dataset.teachers.length} คน   กลุ่มเรียน ${dataset.groups.length} กลุ่ม   ห้องเรียน ${dataset.rooms.length} ห้อง`, term);
        drawTable(ctx, y, sumHeaders, slice, sumWidths);
      });
    }
    const hard = verification.checks.filter((c) => c.type === 'hard');
    const soft = verification.checks.filter((c) => c.type === 'soft');
    const chkHeaders = ['ผล', 'ประเภท', 'เงื่อนไข', 'รายละเอียด'];
    const chkWidths = [8, 12, 30, 50];
    const chkRows = verification.checks.map((c) => ({
      cells: [c.ok ? 'ผ่าน' : 'ไม่ผ่าน', c.type === 'hard' ? 'ต้องเป็นไปตาม' : 'ถ้าเป็นไปได้', c.label, c.detail.slice(0, 8).join('\n') + (c.detail.length > 8 ? `\nและอีก ${c.detail.length - 8} รายการ` : '')],
      style: c.ok ? 'ok' : 'bad',
    }));
    for (const slice of paginate(chkHeaders, chkRows, chkWidths, top)) {
      jobs.push(async (ctx) => {
        const y = header(ctx, 'รายงานการตรวจเงื่อนไข', `ผ่านเงื่อนไขบังคับ ${hard.filter((c) => c.ok).length}/${hard.length} ข้อ   เงื่อนไขที่ควรทำ ${soft.filter((c) => c.ok).length}/${soft.length} ข้อ`, term);
        drawTable(ctx, y, chkHeaders, slice, chkWidths);
      });
    }
  }
  {
    for (const g of dataset.groups.filter((x) => sel.groups.includes(x.id))) {
      const gs = verification.groupSummary.find((x) => x.id === g.id);
      jobs.push(async (ctx) => {
        const y = header(ctx, `ตารางเรียน กลุ่ม ${g.name}`, `ระดับชั้น ${g.level || '-'}   นักเรียน ${g.students || '-'} คน   ครูที่ปรึกษา ${gs?.advisor || '-'}   เรียนรวม ${gs?.hours || 0} คาบต่อสัปดาห์`, term);
        drawGrid(ctx, result, 'group', g.id, y);
      });
    }
  }
  {
    for (const t of dataset.teachers.filter((x) => sel.teachers.includes(x.id))) {
      const ts = verification.teacherSummary.find((x) => x.id === t.id);
      jobs.push(async (ctx) => {
        const y = header(ctx, `ตารางสอน ${t.name}`, `ตำแหน่ง ${t.position || '-'}   แผนก ${t.department || '-'}   ชั่วโมงสอน ${ts?.hours || 0} ชม./สัปดาห์ (กำหนด ${t.minHours}-${t.maxHours})`, term);
        drawGrid(ctx, result, 'teacher', t.id, y);
      });
    }
  }
  {
    for (const r of dataset.rooms.filter((x) => sel.rooms.includes(x.id))) {
      const rs = verification.roomSummary.find((x) => x.id === r.id);
      jobs.push(async (ctx) => {
        const y = header(ctx, `ตารางการใช้ห้อง ${r.name}`, `ประเภท ${r.type || '-'}   ใช้งาน ${rs?.hours || 0} คาบ (${rs?.usage || 0}%)`, term);
        drawGrid(ctx, result, 'room', r.id, y);
      });
    }
  }
  const pages = [];
  for (let i = 0; i < jobs.length; i += 1) {
    const { canvas, ctx } = newPage();
    await jobs[i](ctx);
    footer(ctx, i + 1, jobs.length, stamp);
    pages.push(await toJpeg(canvas));
    onProgress(i + 1, jobs.length);
    await new Promise((r) => setTimeout(r, 0));
  }
  return pages;
}
