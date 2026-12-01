// โครงสร้างข้อมูลนำเข้า: ชื่อตาราง ชื่อคอลัมน์ภาษาไทย และชื่อสำรองที่ระบบยอมรับ
// ใช้ร่วมกันระหว่างหน้านำเข้า ตัวอ่านไฟล์ ตัวส่งออกแม่แบบ และฟอร์มแก้ไขข้อมูล

export const TABLES = [
  {
    key: 'teachers',
    label: 'ครูผู้สอน',
    aliases: ['ครูผู้สอน', 'ครู', 'ข้อมูลครู', 'ข้อมูลครูผู้สอน', 'teachers', 'teacher'],
    fields: [
      { key: 'id', label: 'รหัสครู', aliases: ['รหัส', 'id', 'รหัสครู'], type: 'text', required: true, example: 'T01' },
      { key: 'name', label: 'ชื่อครู', aliases: ['ชื่อ', 'ชื่อครู', 'ชื่อ-สกุล', 'name'], type: 'text', required: true, example: 'ครูอภิชาต' },
      { key: 'department', label: 'แผนก', aliases: ['แผนก', 'แผนกวิชา', 'department'], type: 'text', example: 'คอมพิวเตอร์' },
      { key: 'position', label: 'ตำแหน่ง', aliases: ['ตำแหน่ง', 'position'], type: 'text', example: 'หัวหน้าแผนก', hint: 'เช่น หัวหน้าแผนก, ครูประจำ, ครูสามัญ' },
      { key: 'minHours', label: 'ชั่วโมงขั้นต่ำ', aliases: ['ชั่วโมงขั้นต่ำ', 'ชม.ขั้นต่ำ', 'min', 'minhours'], type: 'int', example: '18' },
      { key: 'maxHours', label: 'ชั่วโมงสูงสุด', aliases: ['ชั่วโมงสูงสุด', 'ชม.สูงสุด', 'max', 'maxhours'], type: 'int', example: '24' },
      { key: 'subjects', label: 'วิชาที่สอน', aliases: ['วิชาที่สอน', 'วิชาที่สอนได้', 'subjects'], type: 'list', example: '', hint: 'รหัสหรือชื่อวิชา คั่นด้วย ; (เว้นว่างได้ถ้ากำหนดที่รายวิชา)' },
      { key: 'unavailable', label: 'เวลาไม่สะดวก (ห้ามจัด)', aliases: ['เวลาไม่สะดวก', 'เวลาไม่สะดวก (ห้ามจัด)', 'unavailable'], type: 'times', example: '', hint: 'เช่น จันทร์ 08:00-12:00; ศุกร์ 13:00-17:00' },
      { key: 'avoid', label: 'เวลาที่ขอเลี่ยง (ถ้าเป็นไปได้)', aliases: ['เวลาที่ขอเลี่ยง', 'เวลาที่ขอเลี่ยง (ถ้าเป็นไปได้)', 'avoid'], type: 'times', example: '', hint: 'ระบบจะพยายามไม่จัด แต่จัดได้ถ้าจำเป็น' },
      { key: 'teachDaily', label: 'ต้องสอนทุกวัน', aliases: ['ต้องสอนทุกวัน', 'teachdaily'], type: 'bool', example: 'ใช่' },
    ],
  },
  {
    key: 'groups',
    label: 'กลุ่มเรียน',
    aliases: ['กลุ่มเรียน', 'ชั้นเรียน', 'นักเรียน', 'ข้อมูลกลุ่มเรียน', 'groups', 'group', 'classes'],
    fields: [
      { key: 'id', label: 'รหัสกลุ่ม', aliases: ['รหัส', 'รหัสกลุ่ม', 'id'], type: 'text', required: true, example: 'G11' },
      { key: 'name', label: 'ชื่อกลุ่ม', aliases: ['ชื่อกลุ่ม', 'ชั้นเรียน', 'ชื่อ', 'name'], type: 'text', required: true, example: 'ปวช.1/1' },
      { key: 'level', label: 'ระดับชั้น', aliases: ['ระดับชั้น', 'ระดับ', 'level'], type: 'text', example: 'ปวช.1' },
      { key: 'students', label: 'จำนวนนักเรียน', aliases: ['จำนวนนักเรียน', 'นักเรียน', 'students'], type: 'int', example: '18' },
      { key: 'advisor', label: 'ครูที่ปรึกษา', aliases: ['ครูที่ปรึกษา', 'advisor'], type: 'text', example: 'T01', hint: 'รหัสหรือชื่อครู' },
    ],
  },
  {
    key: 'rooms',
    label: 'ห้องเรียน',
    aliases: ['ห้องเรียน', 'ห้อง', 'สถานที่', 'ห้องปฏิบัติการ', 'ห้องปฎิบัติการ', 'rooms', 'room'],
    fields: [
      { key: 'id', label: 'รหัสห้อง', aliases: ['รหัส', 'รหัสห้อง', 'id'], type: 'text', required: true, example: 'R01' },
      { key: 'name', label: 'ชื่อห้อง', aliases: ['ชื่อห้อง', 'ชื่อ', 'name'], type: 'text', required: true, example: 'ห้องคอมพิวเตอร์ 1' },
      { key: 'type', label: 'ประเภทห้อง', aliases: ['ประเภท', 'ประเภทห้อง', 'type'], type: 'text', required: true, example: 'คอมพิวเตอร์' },
      { key: 'capacity', label: 'ความจุ', aliases: ['ความจุ', 'จำนวนที่นั่ง', 'capacity'], type: 'int', example: '' },
    ],
  },
  {
    key: 'subjects',
    label: 'รายวิชา',
    aliases: ['รายวิชา', 'วิชา', 'ข้อมูลรายวิชา', 'subjects', 'subject'],
    fields: [
      { key: 'id', label: 'รหัสวิชา', aliases: ['รหัส', 'รหัสวิชา', 'id', 'code'], type: 'text', required: true, example: 'S01' },
      { key: 'name', label: 'ชื่อวิชา', aliases: ['ชื่อวิชา', 'ชื่อ', 'name'], type: 'text', required: true, example: 'การเขียนโปรแกรมคอมพิวเตอร์' },
      { key: 'category', label: 'หมวดวิชา', aliases: ['หมวด', 'หมวดวิชา', 'category'], type: 'text', example: 'วิชาชีพเฉพาะ' },
      { key: 'periods', label: 'จำนวนคาบต่อสัปดาห์', aliases: ['จำนวนคาบ', 'คาบ', 'จำนวนคาบต่อสัปดาห์', 'ชั่วโมง', 'periods'], type: 'int', required: true, example: '4' },
      { key: 'roomType', label: 'ประเภทห้อง', aliases: ['ประเภทห้อง', 'ห้องเรียน', 'roomtype'], type: 'text', example: 'คอมพิวเตอร์', hint: 'ประเภทห้องที่ต้องใช้ หรือ - ถ้าไม่ต้องจองห้อง' },
      { key: 'location', label: 'สถานที่ (ถ้าไม่จองห้อง)', aliases: ['สถานที่', 'สถานที่ (ถ้าไม่จองห้อง)', 'location'], type: 'text', example: '' },
      { key: 'teacherDepartment', label: 'แผนกผู้สอน', aliases: ['แผนกผู้สอน', 'teacherdepartment'], type: 'text', example: 'คอมพิวเตอร์', hint: 'ครูทุกคนในแผนกนี้สอนวิชานี้ได้' },
      { key: 'teachers', label: 'ครูผู้สอน', aliases: ['ครูผู้สอน', 'ผู้สอน', 'teachers'], type: 'list', example: '', hint: 'ระบุเจาะจงรหัส/ชื่อครู คั่นด้วย ;' },
      { key: 'combined', label: 'เรียนรวมทุกกลุ่ม', aliases: ['เรียนรวม', 'เรียนรวมทุกกลุ่ม', 'combined'], type: 'bool', example: 'ไม่' },
      { key: 'advisorOnly', label: 'สอนโดยครูที่ปรึกษา', aliases: ['สอนโดยครูที่ปรึกษา', 'ครูที่ปรึกษาสอน', 'advisoronly'], type: 'bool', example: 'ไม่' },
      { key: 'fixedTime', label: 'เวลาที่กำหนดตายตัว', aliases: ['เวลาเรียน', 'เวลาที่กำหนด', 'เวลาที่กำหนดตายตัว', 'fixedtime'], type: 'times', example: '', hint: 'เช่น พุธ 15:00-17:00' },
      { key: 'groups', label: 'กลุ่มที่เรียน', aliases: ['กลุ่มที่เรียน', 'groups'], type: 'list', example: '', hint: 'เว้นว่าง = ทุกกลุ่ม' },
    ],
  },
];

export const SETTINGS_FIELDS = [
  { key: 'term', label: 'ภาคเรียน', type: 'text', example: '1/2569' },
  { key: 'days', label: 'วันเรียน', type: 'list', example: 'จันทร์;อังคาร;พุธ;พฤหัสบดี;ศุกร์' },
  { key: 'dayStart', label: 'เวลาเริ่มคาบแรก', type: 'time', example: '08:00' },
  { key: 'periodMinutes', label: 'นาทีต่อคาบ', type: 'int', example: '60' },
  { key: 'lunchStart', label: 'พักเที่ยงเริ่ม', type: 'time', example: '12:00' },
  { key: 'lunchEnd', label: 'พักเที่ยงสิ้นสุด', type: 'time', example: '13:00' },
  { key: 'preferredEnd', label: 'ไม่ควรเรียนเกิน', type: 'time', example: '17:00' },
  { key: 'latestEnd', label: 'เลิกเรียนช้าสุดที่ยอมได้', type: 'time', example: '18:00' },
  { key: 'allowSplit', label: 'ยอมฉีกคาบถ้าจำเป็น', type: 'bool', example: 'ใช่' },
  { key: 'startEveryDay', label: 'ทุกกลุ่มเริ่มเรียนคาบแรกทุกวัน', type: 'bool', example: 'ใช่' },
];

export const SETTINGS_TABLE = {
  key: 'settings',
  label: 'ตั้งค่า',
  aliases: ['ตั้งค่า', 'การตั้งค่า', 'settings', 'config'],
};

export const DEFAULT_SETTINGS = {
  term: '1/2569',
  days: ['จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์'],
  dayStart: '08:00',
  periodMinutes: 60,
  lunchStart: '12:00',
  lunchEnd: '13:00',
  preferredEnd: '17:00',
  latestEnd: '18:00',
  allowSplit: true,
  startEveryDay: true,
};

export function emptyDataset() {
  return { settings: { ...DEFAULT_SETTINGS }, teachers: [], groups: [], rooms: [], subjects: [] };
}

/**
 * ลดความต่างของการสะกดไทยที่มักเพี้ยนเมื่ออ่านจาก PDF (วรรณยุกต์/การันต์หาย, สระอำแยกเป็น ํ+า)
 * ใช้เฉพาะตอนเปรียบเทียบ ไม่ได้แก้ข้อความที่แสดง
 */
export function thaiFold(s) {
  return String(s ?? '')
    .replace(/\u0E4D([\u0E48-\u0E4B]?)\u0E32/g, '\u0E33')
    .replace(/[\u0E47-\u0E4E]/g, '');
}

export function normKey(s) {
  return thaiFold(s)
    .toLowerCase()
    .replace(/[\s_\-()（）.:]/g, '')
    .trim();
}

/** หาว่าหัวคอลัมน์ตรงกับ field ใด */
export function matchField(table, header) {
  const h = normKey(header);
  if (!h) return null;
  for (const f of table.fields) {
    if (normKey(f.key) === h || normKey(f.label) === h || f.aliases.some((a) => normKey(a) === h)) return f;
  }
  return null;
}

/** เดาว่าชุดหัวคอลัมน์เป็นตารางใด (เลือกตารางที่ตรงมากที่สุด) */
export function detectTable(headers) {
  let best = null;
  let bestScore = 0;
  for (const t of TABLES) {
    const matched = headers.filter((h) => matchField(t, h)).length;
    const requiredHit = t.fields.filter((f) => f.required).filter((f) => headers.some((h) => matchField(t, h) === f)).length;
    const score = matched + requiredHit * 2;
    if (score > bestScore) {
      best = t;
      bestScore = score;
    }
  }
  return bestScore >= 3 ? best : null;
}

export function findTableByName(name) {
  const n = normKey(name).replace(/^\[|\]$/g, '');
  if (SETTINGS_TABLE.aliases.some((a) => normKey(a) === n)) return SETTINGS_TABLE;
  return TABLES.find((t) => t.aliases.some((a) => normKey(a) === n)) || null;
}

const TRUE_WORDS = ['ใช่', 'true', 'yes', 'y', '1', 'จริง', 'ต้อง', 'x', '✓'];
export function parseBool(v) {
  if (typeof v === 'boolean') return v;
  const k = thaiFold(String(v ?? '').trim().toLowerCase());
  return TRUE_WORDS.some((w) => thaiFold(w) === k);
}

export function parseList(v) {
  if (Array.isArray(v)) return v.map((x) => String(x).trim()).filter(Boolean);
  const s = String(v ?? '').trim();
  if (!s || s === '-') return [];
  return s.split(/[;,\n|]/).map((x) => x.trim()).filter(Boolean);
}

export function parseIntSafe(v) {
  if (v === '' || v === null || v === undefined) return null;
  const n = Number(String(v).replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? Math.round(n) : null;
}
