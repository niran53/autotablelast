// แปลงข้อมูลดิบ (จากไฟล์หรือฟอร์ม) ให้เป็นชุดข้อมูลมาตรฐาน พร้อมตรวจความถูกต้องและจับคู่ชื่อที่พิมพ์ต่างกันเล็กน้อย
import { DEFAULT_SETTINGS, TABLES, parseBool, parseIntSafe, parseList, thaiFold } from './schema.js';
import { DEFAULT_DAYS, canonicalDay, parseTimeRanges, toMin, fromMin } from './time.js';

const NO_ROOM_WORDS = ['', '-', 'ไม่ใช้ห้อง', 'ไม่จองห้อง', 'ไม่ระบุ', 'none', 'ไม่มี'];

export function normName(s) {
  return thaiFold(s)
    .toLowerCase()
    .replace(/^(ครู|อาจารย์|อ\.|นางสาว|นาย|นาง|ดร\.|mr\.|mrs\.|ms\.)\s*/g, '')
    .replace(/^(วิชา)\s*/g, '')
    .replace(/^(ห้อง)\s*/g, '')
    .replace(/[\s._\-()]/g, '');
}

export function normRoomType(s) {
  return thaiFold(s)
    .toLowerCase()
    .replace(/^ห้อง/, '')
    .replace(/\(.*?\)/g, '')
    .replace(/\s+/g, '')
    .trim();
}

function levenshtein(a, b) {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i += 1) {
    const cur = [i];
    for (let j = 1; j <= n; j += 1) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

/** สร้างตัวค้นหาอ้างอิง: หาด้วยรหัส ชื่อ ชื่อแบบตัดคำนำหน้า และชื่อที่สะกดต่างกัน 1 ตัวอักษร */
function makeResolver(items, kindLabel, warnings) {
  const byId = new Map(items.map((x) => [String(x.id).toLowerCase(), x]));
  const byName = new Map();
  for (const x of items) {
    byName.set(String(x.name).toLowerCase().trim(), x);
    byName.set(normName(x.name), x);
  }
  const cache = new Map();
  return function resolve(ref, context) {
    const raw = String(ref ?? '').trim();
    if (!raw) return null;
    const key = raw.toLowerCase();
    if (cache.has(key)) return cache.get(key);
    let found = byId.get(key) || byName.get(key) || byName.get(normName(raw)) || null;
    if (!found) {
      const n = normName(raw);
      let best = null;
      let bestD = Infinity;
      for (const x of items) {
        const d = levenshtein(n, normName(x.name));
        if (d < bestD) {
          bestD = d;
          best = x;
        }
      }
      const tolerance = n.length >= 8 ? 2 : n.length >= 4 ? 1 : 0;
      if (best && bestD <= tolerance) {
        found = best;
        warnings.push(`${context}: "${raw}" ไม่ตรงกับ${kindLabel}ใดเลย ระบบจับคู่ให้เป็น "${best.name}" (${best.id}) โปรดตรวจสอบ`);
      }
    }
    cache.set(key, found);
    return found;
  };
}

function normalizeSettings(raw = {}, errors, warnings) {
  const s = { ...DEFAULT_SETTINGS, ...raw };
  const days = parseList(s.days).map((d) => canonicalDay(d) || d);
  s.days = days.length ? days : DEFAULT_DAYS.slice();
  for (const k of ['dayStart', 'lunchStart', 'lunchEnd', 'preferredEnd', 'latestEnd']) {
    const m = toMin(s[k]);
    if (Number.isNaN(m)) {
      errors.push(`ตั้งค่า: เวลา "${s[k]}" ของ ${k} ไม่ถูกต้อง ใช้ค่าเริ่มต้น ${DEFAULT_SETTINGS[k]}`);
      s[k] = DEFAULT_SETTINGS[k];
    } else s[k] = fromMin(m);
  }
  s.periodMinutes = parseIntSafe(s.periodMinutes) || 60;
  if (toMin(s.latestEnd) < toMin(s.preferredEnd)) {
    warnings.push('ตั้งค่า: เวลาเลิกช้าสุดน้อยกว่าเวลาที่ไม่ควรเกิน ระบบปรับให้เท่ากัน');
    s.latestEnd = s.preferredEnd;
  }
  s.allowSplit = raw.allowSplit === undefined ? true : parseBool(raw.allowSplit);
  s.startEveryDay = raw.startEveryDay === undefined ? true : parseBool(raw.startEveryDay);
  s.term = String(s.term ?? '').trim();
  return s;
}

function dedupe(list, kind, errors) {
  const seen = new Set();
  const out = [];
  for (const x of list) {
    const k = String(x.id).toLowerCase();
    if (seen.has(k)) {
      errors.push(`${kind}: รหัส "${x.id}" ซ้ำกัน ใช้เฉพาะรายการแรก`);
      continue;
    }
    seen.add(k);
    out.push(x);
  }
  return out;
}

function autoId(prefix, i) {
  return `${prefix}${String(i + 1).padStart(2, '0')}`;
}

/**
 * ทำความสะอาดชุดข้อมูล
 * คืน { dataset, errors, warnings } โดย errors คือปัญหาที่ต้องแก้ก่อนจัดตาราง
 */
export function normalizeDataset(raw) {
  const errors = [];
  const warnings = [];
  const src = raw || {};
  const settings = normalizeSettings(src.settings || {}, errors, warnings);

  const teachers = dedupe(
    (src.teachers || []).filter((t) => t && (t.name || t.id)).map((t, i) => {
      const un = parseTimeRanges(t.unavailable);
      const av = parseTimeRanges(t.avoid);
      un.errors.forEach((e) => errors.push(`ครู ${t.name || t.id}: ${e}`));
      av.errors.forEach((e) => errors.push(`ครู ${t.name || t.id}: ${e}`));
      const minH = parseIntSafe(t.minHours);
      const maxH = parseIntSafe(t.maxHours);
      return {
        id: String(t.id || autoId('T', i)).trim(),
        name: String(t.name || t.id).trim(),
        department: String(t.department ?? '').trim(),
        position: String(t.position ?? '').trim(),
        minHours: minH ?? 0,
        maxHours: maxH ?? 40,
        subjects: parseList(t.subjects),
        unavailable: un.items,
        avoid: av.items,
        teachDaily: parseBool(t.teachDaily),
      };
    }),
    'ครูผู้สอน',
    errors,
  );
  for (const t of teachers) {
    if (t.minHours > t.maxHours) errors.push(`ครู ${t.name}: ชั่วโมงขั้นต่ำ (${t.minHours}) มากกว่าชั่วโมงสูงสุด (${t.maxHours})`);
  }

  const rooms = dedupe(
    (src.rooms || []).filter((r) => r && (r.name || r.id)).map((r, i) => ({
      id: String(r.id || autoId('R', i)).trim(),
      name: String(r.name || r.id).trim(),
      type: String(r.type ?? '').trim(),
      typeKey: normRoomType(r.type),
      capacity: parseIntSafe(r.capacity) || 0,
    })),
    'ห้องเรียน',
    errors,
  );
  for (const r of rooms) if (!r.typeKey) errors.push(`ห้อง ${r.name}: ยังไม่ระบุประเภทห้อง`);

  const resolveTeacher = makeResolver(teachers, 'ครู', warnings);

  const groups = dedupe(
    (src.groups || []).filter((g) => g && (g.name || g.id)).map((g, i) => {
      const adv = g.advisor ? resolveTeacher(g.advisor, `กลุ่ม ${g.name || g.id}`) : null;
      if (g.advisor && !adv) errors.push(`กลุ่ม ${g.name || g.id}: ไม่พบครูที่ปรึกษา "${g.advisor}" ในรายชื่อครู`);
      return {
        id: String(g.id || autoId('G', i)).trim(),
        name: String(g.name || g.id).trim(),
        level: String(g.level ?? '').trim(),
        students: parseIntSafe(g.students) || 0,
        advisor: adv ? adv.id : '',
      };
    }),
    'กลุ่มเรียน',
    errors,
  );
  const resolveGroup = makeResolver(groups, 'กลุ่มเรียน', warnings);
  const roomTypeKeys = new Set(rooms.map((r) => r.typeKey));

  const subjects = dedupe(
    (src.subjects || []).filter((s) => s && (s.name || s.id)).map((s, i) => {
      const label = s.name || s.id;
      const periods = parseIntSafe(s.periods) || 0;
      if (periods <= 0) errors.push(`วิชา ${label}: จำนวนคาบต้องมากกว่า 0`);
      let roomTypeRaw = String(s.roomType ?? '').trim();
      let location = String(s.location ?? '').trim();
      let typeKey = normRoomType(roomTypeRaw);
      if (NO_ROOM_WORDS.includes(typeKey)) typeKey = '';
      else if (!roomTypeKeys.has(typeKey)) {
        // ไม่มีห้องประเภทนี้ในระบบ ถือเป็นสถานที่ภายนอก (เช่น สนาม)
        warnings.push(`วิชา ${label}: ไม่มีห้องประเภท "${roomTypeRaw}" ในข้อมูลห้อง ระบบถือเป็นสถานที่ "${roomTypeRaw}" และไม่ตรวจการใช้ห้องซ้อน`);
        if (!location) location = roomTypeRaw;
        typeKey = '';
      }
      const fixed = parseTimeRanges(s.fixedTime);
      fixed.errors.forEach((e) => errors.push(`วิชา ${label}: ${e}`));
      const teacherRefs = parseList(s.teachers);
      const teacherIds = [];
      for (const ref of teacherRefs) {
        const t = resolveTeacher(ref, `วิชา ${label}`);
        if (t) teacherIds.push(t.id);
        else errors.push(`วิชา ${label}: ไม่พบครู "${ref}"`);
      }
      const groupIds = [];
      for (const ref of parseList(s.groups)) {
        const g = resolveGroup(ref, `วิชา ${label}`);
        if (g) groupIds.push(g.id);
        else errors.push(`วิชา ${label}: ไม่พบกลุ่มเรียน "${ref}"`);
      }
      return {
        id: String(s.id || autoId('S', i)).trim(),
        name: String(s.name || s.id).trim(),
        category: String(s.category ?? '').trim(),
        periods,
        roomType: typeKey ? roomTypeRaw : '',
        roomTypeKey: typeKey,
        location,
        teacherDepartment: String(s.teacherDepartment ?? '').trim(),
        teachers: teacherIds,
        combined: parseBool(s.combined),
        advisorOnly: parseBool(s.advisorOnly),
        fixedTime: fixed.items,
        groups: groupIds,
      };
    }),
    'รายวิชา',
    errors,
  );

  // วิชาที่ครูระบุว่าสอนได้ (จากตารางครู)
  const resolveSubject = makeResolver(subjects, 'วิชา', warnings);
  for (const t of teachers) {
    const ids = [];
    for (const ref of t.subjects) {
      const s = resolveSubject(ref, `ครู ${t.name}`);
      if (s) ids.push(s.id);
      else errors.push(`ครู ${t.name}: ไม่พบวิชา "${ref}"`);
    }
    t.subjects = ids;
  }

  const dataset = { settings, teachers, groups, rooms, subjects };
  // ครูที่มีสิทธิ์สอนแต่ละวิชา
  for (const s of subjects) {
    const elig = eligibleTeachers(dataset, s);
    if (!s.advisorOnly && elig.length === 0) {
      errors.push(`วิชา ${s.name}: ไม่มีครูที่สอนได้ (กำหนดครูผู้สอน, แผนกผู้สอน หรือวิชาที่สอนในตารางครู)`);
    }
    if (s.advisorOnly) {
      const gs = s.groups.length ? s.groups : groups.map((g) => g.id);
      for (const gid of gs) {
        const g = groups.find((x) => x.id === gid);
        if (g && !g.advisor) errors.push(`วิชา ${s.name} ต้องสอนโดยครูที่ปรึกษา แต่กลุ่ม ${g.name} ยังไม่มีครูที่ปรึกษา`);
      }
    }
    const fixedHours = s.fixedTime.reduce((a, f) => a + (toMin(f.end) - toMin(f.start)) / settings.periodMinutes, 0);
    if (s.fixedTime.length && Math.round(fixedHours) !== s.periods) {
      errors.push(`วิชา ${s.name}: เวลาที่กำหนดตายตัวรวม ${fixedHours} คาบ แต่จำนวนคาบของวิชาคือ ${s.periods}`);
    }
    if (s.roomTypeKey && !rooms.some((r) => r.typeKey === s.roomTypeKey)) {
      errors.push(`วิชา ${s.name}: ไม่มีห้องประเภท ${s.roomType}`);
    }
  }
  if (!teachers.length) errors.push('ยังไม่มีข้อมูลครูผู้สอน');
  if (!groups.length) errors.push('ยังไม่มีข้อมูลกลุ่มเรียน');
  if (!subjects.length) errors.push('ยังไม่มีข้อมูลรายวิชา');

  return { dataset, errors, warnings };
}

export function eligibleTeachers(dataset, subject) {
  if (subject.teachers && subject.teachers.length) return subject.teachers.slice();
  const bySubject = dataset.teachers.filter((t) => (t.subjects || []).includes(subject.id)).map((t) => t.id);
  if (bySubject.length) return bySubject;
  if (subject.teacherDepartment) {
    return dataset.teachers.filter((t) => normName(t.department) === normName(subject.teacherDepartment)).map((t) => t.id);
  }
  return [];
}

export function subjectGroups(dataset, subject) {
  return subject.groups && subject.groups.length ? subject.groups.slice() : dataset.groups.map((g) => g.id);
}

/** สรุปภาพรวมความต้องการเพื่อตรวจว่าจัดได้หรือไม่ก่อนเริ่ม */
export function analyzeDataset(dataset, timeModel) {
  const issues = [];
  const slots = timeModel.D * timeModel.P;
  const preferredSlots = timeModel.D * timeModel.periods.filter((p) => !p.late).length;
  const groupHours = new Map(dataset.groups.map((g) => [g.id, 0]));
  for (const s of dataset.subjects) for (const gid of subjectGroups(dataset, s)) groupHours.set(gid, (groupHours.get(gid) || 0) + s.periods);

  for (const g of dataset.groups) {
    const h = groupHours.get(g.id) || 0;
    if (h > slots) issues.push({ level: 'error', text: `กลุ่ม ${g.name} ต้องเรียน ${h} คาบ แต่มีเวลาให้จัดเพียง ${slots} คาบต่อสัปดาห์` });
    else if (h > preferredSlots) issues.push({ level: 'warn', text: `กลุ่ม ${g.name} เรียน ${h} คาบ เกินเวลาก่อน ${timeModel.preferredEnd} (${preferredSlots} คาบ) บางคาบจะเลิกช้ากว่ากำหนด` });
  }

  // ภาระงานครู: ชั่วโมงบังคับ (ลูกเสือ/วิชาที่มีผู้สอนคนเดียว) และชั่วโมงที่อาจได้รับ
  const forced = new Map(dataset.teachers.map((t) => [t.id, 0]));
  const possible = new Map(dataset.teachers.map((t) => [t.id, 0]));
  let flexibleTotal = 0;
  for (const s of dataset.subjects) {
    const gids = subjectGroups(dataset, s);
    if (s.advisorOnly) {
      const advisors = new Set(gids.map((gid) => dataset.groups.find((g) => g.id === gid)?.advisor).filter(Boolean));
      if (s.combined) advisors.forEach((a) => forced.set(a, forced.get(a) + s.periods));
      else gids.forEach((gid) => {
        const a = dataset.groups.find((g) => g.id === gid)?.advisor;
        if (a) forced.set(a, forced.get(a) + s.periods);
      });
      continue;
    }
    const elig = eligibleTeachers(dataset, s);
    const units = s.combined ? 1 : gids.length;
    if (elig.length === 1) forced.set(elig[0], forced.get(elig[0]) + s.periods * units);
    else {
      flexibleTotal += s.periods * units;
      elig.forEach((t) => possible.set(t, possible.get(t) + s.periods * units));
    }
  }
  const teacherStats = dataset.teachers.map((t) => {
    const blocked = t.unavailable.reduce((a, u) => a + (toMin(u.end) - toMin(u.start)) / dataset.settings.periodMinutes, 0);
    const capacity = Math.max(0, slots - Math.round(blocked));
    const f = forced.get(t.id);
    const p = possible.get(t.id);
    if (f > t.maxHours) issues.push({ level: 'error', text: `ครู ${t.name} มีชั่วโมงบังคับ ${f} ชม. เกินชั่วโมงสูงสุด ${t.maxHours} ชม.` });
    if (f + p < t.minHours) issues.push({ level: 'error', text: `ครู ${t.name} สอนได้สูงสุด ${f + p} ชม. ไม่ถึงขั้นต่ำ ${t.minHours} ชม.` });
    if (Math.min(t.minHours, f + p) > capacity) issues.push({ level: 'error', text: `ครู ${t.name} มีเวลาว่างเพียง ${capacity} คาบ ไม่พอกับชั่วโมงขั้นต่ำ` });
    return { id: t.id, name: t.name, forced: f, possible: p, capacity, min: t.minHours, max: t.maxHours };
  });

  // ความต้องการห้องแต่ละประเภท
  const roomDemand = new Map();
  for (const s of dataset.subjects) {
    if (!s.roomTypeKey) continue;
    const units = s.combined ? 1 : subjectGroups(dataset, s).length;
    roomDemand.set(s.roomTypeKey, (roomDemand.get(s.roomTypeKey) || 0) + s.periods * units);
  }
  const roomStats = [];
  for (const [key, need] of roomDemand) {
    const rs = dataset.rooms.filter((r) => r.typeKey === key);
    const cap = rs.length * slots;
    roomStats.push({ type: rs[0]?.type || key, rooms: rs.length, need, capacity: cap });
    if (need > cap) issues.push({ level: 'error', text: `ห้องประเภท ${rs[0]?.type || key} ต้องใช้ ${need} คาบ แต่มีเพียง ${cap} คาบ (${rs.length} ห้อง)` });
  }

  const totalMin = dataset.teachers.reduce((a, t) => a + t.minHours, 0);
  const totalForced = [...forced.values()].reduce((a, b) => a + b, 0);
  return {
    issues,
    slots,
    groupHours: dataset.groups.map((g) => ({ id: g.id, name: g.name, hours: groupHours.get(g.id) || 0 })),
    teacherStats,
    roomStats,
    totals: { flexible: flexibleTotal, forced: totalForced, minRequired: totalMin },
  };
}
