// เครื่องมือจัดการเวลาและวัน ใช้ร่วมกันทั้งหน้าเว็บและตัวจัดตาราง (ไม่มีการใช้ DOM)

export const DEFAULT_DAYS = ['จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์'];

const DAY_ALIASES = {
  'จันทร์': ['จันทร์', 'จ', 'จ.', 'วันจันทร์', 'mon', 'monday'],
  'อังคาร': ['อังคาร', 'อ', 'อ.', 'วันอังคาร', 'tue', 'tues', 'tuesday'],
  'พุธ': ['พุธ', 'พ', 'พ.', 'วันพุธ', 'wed', 'wednesday'],
  'พฤหัสบดี': ['พฤหัสบดี', 'พฤหัส', 'พฤ', 'พฤ.', 'วันพฤหัสบดี', 'วันพฤหัส', 'thu', 'thur', 'thurs', 'thursday'],
  'ศุกร์': ['ศุกร์', 'ศ', 'ศ.', 'วันศุกร์', 'fri', 'friday'],
  'เสาร์': ['เสาร์', 'ส', 'ส.', 'วันเสาร์', 'sat', 'saturday'],
  'อาทิตย์': ['อาทิตย์', 'อา', 'อา.', 'วันอาทิตย์', 'sun', 'sunday'],
};

/** แปลงชื่อวัน (รองรับตัวย่อ/อังกฤษ) ให้เป็นชื่อวันมาตรฐาน คืน null ถ้าไม่รู้จัก */
const fold = (s) => String(s ?? '').replace(/\u0E4D\u0E32/g, '\u0E33').replace(/[\u0E47-\u0E4E]/g, '').trim().toLowerCase().replace(/\s+/g, '');

export function canonicalDay(text) {
  const key = fold(text);
  if (!key) return null;
  for (const [day, aliases] of Object.entries(DAY_ALIASES)) {
    if (aliases.some((a) => fold(a) === key)) return day;
  }
  return null;
}

/** "08:00" หรือ "8.00" หรือ "08.00 น." -> นาทีนับจากเที่ยงคืน; คืน NaN ถ้าอ่านไม่ได้ */
export function toMin(text) {
  // เวลาจาก Excel ที่เป็นเศษส่วนของวัน เช่น 0.3333 = 08:00
  if (typeof text === 'number' && text > 0 && text < 1) return Math.round(text * 1440);
  if (/^0?\.\d+$/.test(String(text ?? '').trim())) return Math.round(Number(text) * 1440);
  const m = /^(\d{1,2})\s*[:.]\s*(\d{2})/.exec(String(text ?? '').trim());
  if (!m) {
    const h = /^(\d{1,2})$/.exec(String(text ?? '').trim());
    return h ? Number(h[1]) * 60 : NaN;
  }
  const h = Number(m[1]);
  const mm = Number(m[2]);
  if (h > 24 || mm > 59) return NaN;
  return h * 60 + mm;
}

export function fromMin(min) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * อ่านข้อความช่วงเวลา เช่น "จันทร์ 08:00-12:00; ศุกร์ 13:00-17:00"
 * คืน { items: [{day, start, end}], errors: [string] }
 */
export function parseTimeRanges(text) {
  const items = [];
  const errors = [];
  if (Array.isArray(text)) {
    for (const it of text) {
      if (it && typeof it === 'object') {
        const day = canonicalDay(it.day);
        const s = toMin(it.start);
        const e = toMin(it.end);
        if (!day || Number.isNaN(s) || Number.isNaN(e) || e <= s) errors.push(`ช่วงเวลาไม่ถูกต้อง: ${JSON.stringify(it)}`);
        else items.push({ day, start: fromMin(s), end: fromMin(e) });
      } else if (typeof it === 'string') {
        const r = parseTimeRanges(it);
        items.push(...r.items);
        errors.push(...r.errors);
      }
    }
    return { items, errors };
  }
  const raw = String(text ?? '').trim();
  if (!raw || raw === '-') return { items, errors };
  const parts = raw.split(/[;,\n]|และ/).map((p) => p.trim()).filter(Boolean);
  for (const part of parts) {
    const m = /^(.+?)\s*(\d{1,2}\s*[:.]\s*\d{2})\s*(?:น\.)?\s*(?:-|–|ถึง|to)\s*(\d{1,2}\s*[:.]\s*\d{2})/i.exec(part);
    if (!m) {
      errors.push(`อ่านช่วงเวลาไม่ได้: "${part}" (ตัวอย่างที่ถูกต้อง: จันทร์ 08:00-12:00)`);
      continue;
    }
    const day = canonicalDay(m[1].replace(/^วัน/, '').trim()) || canonicalDay(m[1]);
    const s = toMin(m[2]);
    const e = toMin(m[3]);
    if (!day) errors.push(`ไม่รู้จักวัน "${m[1].trim()}"`);
    else if (Number.isNaN(s) || Number.isNaN(e) || e <= s) errors.push(`เวลาไม่ถูกต้อง: "${part}"`);
    else items.push({ day, start: fromMin(s), end: fromMin(e) });
  }
  return { items, errors };
}

export function formatTimeRanges(items) {
  return (items || []).map((i) => `${i.day} ${i.start}-${i.end}`).join('; ');
}

/**
 * สร้างโมเดลคาบเรียนจากการตั้งค่า
 * periods: คาบที่สอนได้ทั้งหมดในหนึ่งวัน (ไม่รวมพักเที่ยง)
 * segment: กลุ่มคาบที่ต่อเนื่องกัน (เช้า/บ่าย) วิชาหนึ่งก้อนต้องอยู่ใน segment เดียว
 */
export function buildTimeModel(settings) {
  const days = (settings.days && settings.days.length ? settings.days : DEFAULT_DAYS).slice();
  const start = toMin(settings.dayStart ?? '08:00');
  const len = Number(settings.periodMinutes ?? 60);
  const latest = toMin(settings.latestEnd ?? '17:00');
  const preferred = toMin(settings.preferredEnd ?? '17:00');
  const lunchS = toMin(settings.lunchStart ?? '12:00');
  const lunchE = toMin(settings.lunchEnd ?? '13:00');
  const hasLunch = !Number.isNaN(lunchS) && !Number.isNaN(lunchE) && lunchE > lunchS;

  const periods = [];
  let t = start;
  let seg = 0;
  let guard = 0;
  while (t + len <= latest && guard++ < 200) {
    if (hasLunch && t < lunchE && t + len > lunchS) {
      if (periods.length) seg += 1;
      t = Math.max(t + 1, lunchE);
      continue;
    }
    periods.push({
      index: periods.length,
      startMin: t,
      endMin: t + len,
      start: fromMin(t),
      end: fromMin(t + len),
      segment: seg,
      late: t + len > preferred,
    });
    t += len;
  }
  return {
    days,
    periods,
    D: days.length,
    P: periods.length,
    lunch: hasLunch ? { start: fromMin(lunchS), end: fromMin(lunchE) } : null,
    preferredEnd: fromMin(preferred),
  };
}

/** ช่วงคาบ [startIndex, startIndex+count) ที่ตรงกับช่วงเวลา หรือ null ถ้าไม่ตรงขอบคาบ */
export function rangeToPeriods(tm, startText, endText) {
  const s = toMin(startText);
  const e = toMin(endText);
  const first = tm.periods.findIndex((p) => p.startMin === s);
  if (first < 0) return null;
  let last = first;
  while (last < tm.periods.length && tm.periods[last].endMin < e) last += 1;
  if (last >= tm.periods.length || tm.periods[last].endMin !== e) return null;
  for (let i = first; i < last; i += 1) {
    if (tm.periods[i].segment !== tm.periods[i + 1].segment) return null;
  }
  return { start: first, count: last - first + 1 };
}

/** คาบที่ทับซ้อนกับช่วงเวลา (ใช้กับเวลาไม่สะดวก) */
export function periodsOverlapping(tm, startText, endText) {
  const s = toMin(startText);
  const e = toMin(endText);
  return tm.periods.filter((p) => p.startMin < e && p.endMin > s).map((p) => p.index);
}

export function formatDuration(ms) {
  const totalSec = ms / 1000;
  const m = Math.floor(totalSec / 60);
  const s = totalSec - m * 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(1).padStart(4, '0')}`;
}
