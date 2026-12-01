// ตรวจผลลัพธ์ตารางแบบอิสระจากตัวจัดตาราง (ตรวจซ้ำจากข้อมูลจริงทุกเงื่อนไข)
import { toMin, canonicalDay } from '../core/time.js';
import { subjectGroups, normName } from '../core/model.js';

function overlaps(aS, aE, bS, bE) {
  return aS < bE && bS < aE;
}

export function verifyResult(dataset, result) {
  const s = dataset.settings;
  const days = result.timeModel.days;
  const placed = result.lessons.filter((l) => l.placed);
  const unplaced = result.lessons.filter((l) => !l.placed);
  const tById = new Map(dataset.teachers.map((t) => [t.id, t]));
  const gById = new Map(dataset.groups.map((g) => [g.id, g]));
  const subById = new Map(dataset.subjects.map((x) => [x.id, x]));
  const rById = new Map(dataset.rooms.map((r) => [r.id, r]));
  const L = placed.map((l) => ({ ...l, s: toMin(l.start), e: toMin(l.end) }));
  const checks = [];
  const add = (key, label, type, problems, okText) => {
    checks.push({ key, label, type, ok: problems.length === 0, detail: problems.length ? problems.slice(0, 50) : [okText || 'ผ่าน'], count: problems.length });
  };

  add('placed', 'จัดคาบเรียนลงตารางครบทุกคาบ', 'hard', unplaced.map((l) => `ยังจัดไม่ได้: ${l.subjectName} (${l.groupNames.join(', ')}) ${l.periods} คาบ`), `จัดครบ ${placed.reduce((a, l) => a + l.periods * l.groupIds.length, 0)} คาบ (รวมทุกกลุ่ม)`);

  const clash = (keyFn, label) => {
    const probs = [];
    for (let i = 0; i < L.length; i += 1) {
      for (let j = i + 1; j < L.length; j += 1) {
        const a = L[i];
        const b = L[j];
        if (a.dayIndex !== b.dayIndex || !overlaps(a.s, a.e, b.s, b.e)) continue;
        const ka = keyFn(a);
        const kb = keyFn(b);
        const common = ka.filter((k) => kb.includes(k));
        if (common.length) probs.push(`${label} ${common.join(', ')} ซ้อนกันวัน${a.day} ${a.start}-${a.end}: ${a.subjectName} กับ ${b.subjectName}`);
      }
    }
    return probs;
  };
  add('groupClash', 'นักเรียนแต่ละกลุ่มไม่เรียนมากกว่า 1 วิชาในเวลาเดียวกัน', 'hard', clash((l) => l.groupNames, 'กลุ่ม'), `ตรวจ ${dataset.groups.length} กลุ่มเรียน ไม่พบคาบซ้อนกัน`);
  add('teacherClash', 'ครูไม่สอนมากกว่า 1 วิชา/1 กลุ่มในเวลาเดียวกัน', 'hard', clash((l) => l.teacherNames, 'ครู'), `ตรวจครู ${dataset.teachers.length} คน ไม่พบการสอนซ้อนกัน`);
  add('roomClash', 'ห้องเรียนไม่ถูกใช้มากกว่า 1 วิชาในเวลาเดียวกัน', 'hard', clash((l) => (l.roomId ? [l.roomName] : []), 'ห้อง'), `ตรวจ ${dataset.rooms.length} ห้อง ไม่พบการใช้ห้องซ้อนกัน`);

  const dayStart = toMin(s.dayStart);
  const lunchS = toMin(s.lunchStart);
  const lunchE = toMin(s.lunchEnd);
  const startProbs = L.filter((l) => l.s < dayStart).map((l) => `${l.subjectName} เริ่ม ${l.start}`);
  if (s.startEveryDay !== false) {
    for (const g of dataset.groups) {
      days.forEach((day, di) => {
        const ls = L.filter((l) => l.dayIndex === di && l.groupIds.includes(g.id));
        const first = ls.length ? Math.min(...ls.map((l) => l.s)) : null;
        if (first === null) startProbs.push(`${g.name} ไม่มีคาบเรียนวัน${day}`);
        else if (first !== dayStart) startProbs.push(`${g.name} วัน${day} เริ่มเรียน ${ls.find((l) => l.s === first).start} น. (ต้องเริ่ม ${s.dayStart} น.)`);
      });
    }
  }
  add('dayStart', `คาบเรียนเริ่มที่เวลา ${s.dayStart} น. ของทุกวัน`, 'hard', startProbs, `ทุกกลุ่มเริ่มเรียน ${s.dayStart} น. ครบทุกวัน`);
  add('lunch', `พักเที่ยงพร้อมกัน ${s.lunchStart}-${s.lunchEnd} น.`, 'hard', L.filter((l) => overlaps(l.s, l.e, lunchS, lunchE)).map((l) => `${l.subjectName} (${l.groupNames.join(', ')}) วัน${l.day} ${l.start}-${l.end}`), 'ไม่มีคาบเรียนในช่วงพักเที่ยง');

  // ชั่วโมงสอนของครู
  const hours = new Map(dataset.teachers.map((t) => [t.id, 0]));
  const daysTaught = new Map(dataset.teachers.map((t) => [t.id, new Set()]));
  for (const l of L) {
    for (const tid of l.teacherIds) {
      hours.set(tid, (hours.get(tid) || 0) + l.periods);
      daysTaught.get(tid)?.add(l.dayIndex);
    }
  }
  const hourProbs = [];
  for (const t of dataset.teachers) {
    const h = hours.get(t.id);
    if (h < t.minHours || h > t.maxHours) hourProbs.push(`${t.name} (${t.position || '-'}) สอน ${h} ชม. ต้องอยู่ระหว่าง ${t.minHours}-${t.maxHours} ชม.`);
  }
  add('hours', 'ชั่วโมงสอนของครูอยู่ในช่วงที่กำหนด (หัวหน้าแผนก 18-24 ชม., ครูประจำอย่างน้อย 18 ชม.)', 'hard', hourProbs, dataset.teachers.filter((t) => t.minHours > 0).map((t) => `${t.name}: ${hours.get(t.id)} ชม. (กำหนด ${t.minHours}-${t.maxHours})`).join(' | ') || 'ผ่าน');

  const dailyProbs = [];
  for (const t of dataset.teachers.filter((x) => x.teachDaily)) {
    const missing = days.filter((_, i) => !daysTaught.get(t.id).has(i));
    if (missing.length) dailyProbs.push(`${t.name} ไม่มีคาบสอนวัน${missing.join(', ')}`);
  }
  add('daily', 'ครูที่กำหนดให้สอนทุกวันมีชั่วโมงสอนทุกวัน', 'hard', dailyProbs, `${dataset.teachers.filter((x) => x.teachDaily).map((t) => t.name).join(', ') || '-'} มีคาบสอนครบทุกวัน`);

  const timeProbs = (field) => {
    const out = [];
    for (const t of dataset.teachers) {
      for (const u of t[field] || []) {
        const us = toMin(u.start);
        const ue = toMin(u.end);
        for (const l of L) {
          if (!l.teacherIds.includes(t.id)) continue;
          if ((canonicalDay(l.day) || l.day) !== (canonicalDay(u.day) || u.day)) continue;
          if (overlaps(l.s, l.e, us, ue)) out.push(`${t.name} สอน ${l.subjectName} วัน${l.day} ${l.start}-${l.end} (ตรงกับช่วง ${u.day} ${u.start}-${u.end})`);
        }
      }
    }
    return out;
  };
  const unavailText = dataset.teachers.filter((t) => t.unavailable.length).map((t) => `${t.name}: ${t.unavailable.map((u) => `${u.day} ${u.start}-${u.end}`).join(', ')}`).join(' | ');
  add('unavailable', 'ไม่จัดคาบในเวลาที่ครูไม่สะดวก', 'hard', timeProbs('unavailable'), unavailText ? `เว้นเวลาให้ ${unavailText}` : 'ไม่มีการกำหนดเวลาไม่สะดวก');

  const roomProbs = [];
  for (const l of L) {
    const sub = subById.get(l.subjectId);
    if (!sub || !sub.roomTypeKey) continue;
    const r = rById.get(l.roomId);
    if (!r || r.typeKey !== sub.roomTypeKey) roomProbs.push(`${l.subjectName} (${l.groupNames.join(', ')}) อยู่ห้อง ${l.roomName} แต่ต้องใช้ห้อง${sub.roomType}`);
  }
  add('roomType', 'วิชาเรียนในห้องประเภทที่กำหนด (วิชาคอมพิวเตอร์อยู่ห้องคอมพิวเตอร์เท่านั้น)', 'hard', roomProbs, 'ทุกวิชาที่ต้องใช้ห้องเฉพาะอยู่ในห้องประเภทที่ถูกต้อง');

  const fixedProbs = [];
  for (const sub of dataset.subjects.filter((x) => x.fixedTime.length)) {
    const ls = L.filter((l) => l.subjectId === sub.id);
    for (const l of ls) {
      const ok = sub.fixedTime.some((f) => (canonicalDay(f.day) || f.day) === (canonicalDay(l.day) || l.day) && toMin(f.start) <= l.s && l.e <= toMin(f.end));
      if (!ok) fixedProbs.push(`${sub.name} (${l.groupNames.join(', ')}) อยู่วัน${l.day} ${l.start}-${l.end} ไม่ตรงเวลาที่กำหนด`);
    }
  }
  const fixedText = dataset.subjects.filter((x) => x.fixedTime.length).map((x) => `${x.name} ${x.fixedTime.map((f) => `วัน${f.day} ${f.start}-${f.end}`).join(', ')}${x.location ? ` ที่${x.location}` : ''}`).join(' | ');
  add('fixed', 'วิชาที่กำหนดเวลาตายตัวอยู่ในเวลาที่กำหนด', 'hard', fixedProbs, fixedText || 'ไม่มีวิชาที่กำหนดเวลาตายตัว');

  const advProbs = [];
  for (const sub of dataset.subjects.filter((x) => x.advisorOnly)) {
    for (const l of L.filter((x) => x.subjectId === sub.id)) {
      const advisors = l.groupIds.map((gid) => gById.get(gid)?.advisor).filter(Boolean);
      if (advisors.some((a) => !l.teacherIds.includes(a)) || l.teacherIds.some((t) => !advisors.includes(t))) advProbs.push(`${sub.name} กลุ่ม ${l.groupNames.join(', ')} สอนโดย ${l.teacherNames.join(', ')} ซึ่งไม่ใช่ครูที่ปรึกษา`);
    }
  }
  add('advisor', 'วิชาที่ต้องสอนโดยครูที่ปรึกษา (ลูกเสือ) สอนโดยครูที่ปรึกษาของกลุ่มนั้น', 'hard', advProbs, dataset.groups.filter((g) => g.advisor).map((g) => `${g.name}: ${tById.get(g.advisor)?.name}`).join(' | ') || 'ผ่าน');

  const coverProbs = [];
  for (const sub of dataset.subjects) {
    for (const gid of subjectGroups(dataset, sub)) {
      const got = L.filter((l) => l.subjectId === sub.id && l.groupIds.includes(gid)).reduce((a, l) => a + l.periods, 0);
      if (got !== sub.periods) coverProbs.push(`${gById.get(gid)?.name}: ${sub.name} ได้ ${got} จาก ${sub.periods} คาบ`);
    }
  }
  add('coverage', 'ทุกกลุ่มได้เรียนครบจำนวนคาบของทุกวิชา', 'hard', coverProbs, dataset.groups.map((g) => `${g.name}: ${L.filter((l) => l.groupIds.includes(g.id)).reduce((a, l) => a + l.periods, 0)} คาบ`).join(' | '));

  // เงื่อนไขที่ควรทำ
  const pref = toMin(s.preferredEnd);
  add('late', `นักเรียนไม่เรียนเกิน ${s.preferredEnd} น.`, 'soft', L.filter((l) => l.e > pref).map((l) => `${l.groupNames.join(', ')} เรียน ${l.subjectName} วัน${l.day} ถึง ${l.end}`), `ทุกกลุ่มเลิกเรียนไม่เกิน ${s.preferredEnd} น.`);

  const splitProbs = [];
  const sameTeacherProbs = [];
  const unitsMap = new Map();
  for (const l of L) {
    const key = `${l.subjectId}|${l.groupIds.join(',')}`;
    if (!unitsMap.has(key)) unitsMap.set(key, []);
    unitsMap.get(key).push(l);
  }
  for (const list of unitsMap.values()) {
    if (list.length > 1) {
      const sub = subById.get(list[0].subjectId);
      const desc = list.map((l) => `วัน${l.day} ${l.start}-${l.end}`).join(', ');
      splitProbs.push(`${list[0].subjectName} (${list[0].groupNames.join(', ')}) แบ่งเป็น ${list.length} ช่วง: ${desc}${sub && sub.periods > 4 ? ' (วิชานี้มีคาบมากกว่าช่วงเช้า/บ่าย จึงต้องแบ่ง)' : ''}`);
    }
    const ts = new Set(list.map((l) => l.teacherIds.join(',')));
    if (ts.size > 1) sameTeacherProbs.push(`${list[0].subjectName} (${list[0].groupNames.join(', ')}) มีผู้สอนหลายคน`);
  }
  add('split', 'ไม่ฉีกคาบเรียนของวิชาเดียวกันออกจากกัน', 'soft', splitProbs, 'ทุกวิชาเรียนต่อเนื่องในช่วงเดียว');
  add('sameTeacher', 'แต่ละวิชาของแต่ละกลุ่มมีผู้สอนคนเดียวกัน', 'soft', sameTeacherProbs, 'ทุกวิชามีผู้สอนคนเดียวตลอดภาคเรียน');
  add('avoid', 'หลีกเลี่ยงเวลาที่ครูขอเว้นไว้ (ถ้าเป็นไปได้)', 'soft', timeProbs('avoid'), dataset.teachers.some((t) => t.avoid.length) ? 'ไม่มีคาบในเวลาที่ขอเลี่ยง' : 'ไม่มีการกำหนดเวลาที่ขอเลี่ยง');

  // ความใกล้เคียงของชั่วโมงสอนในกลุ่มตำแหน่งเดียวกัน
  const sets = new Map();
  for (const t of dataset.teachers) {
    if (!t.position) continue;
    const key = `${normName(t.department)}|${normName(t.position)}`;
    if (!sets.has(key)) sets.set(key, []);
    sets.get(key).push(t);
  }
  const balProbs = [];
  const balInfo = [];
  for (const list of sets.values()) {
    if (list.length < 2) continue;
    const hs = list.map((t) => hours.get(t.id));
    const diff = Math.max(...hs) - Math.min(...hs);
    const text = `${list[0].position} แผนก${list[0].department}: ${list.map((t) => `${t.name} ${hours.get(t.id)} ชม.`).join(', ')} (ต่างกัน ${diff} ชม.)`;
    if (diff > 2) balProbs.push(text);
    else balInfo.push(text);
  }
  add('balance', 'ครูตำแหน่งเดียวกันมีชั่วโมงสอนใกล้เคียงกัน', 'soft', balProbs, balInfo.join(' | ') || 'ผ่าน');

  // สรุป
  const teacherSummary = dataset.teachers.map((t) => {
    const perDay = days.map((_, i) => L.filter((l) => l.dayIndex === i && l.teacherIds.includes(t.id)).reduce((a, l) => a + l.periods, 0));
    const h = hours.get(t.id);
    const subjects = [...new Set(L.filter((l) => l.teacherIds.includes(t.id)).map((l) => l.subjectName))];
    const groups = [...new Set(L.filter((l) => l.teacherIds.includes(t.id)).flatMap((l) => l.groupNames))];
    let status = 'ผ่าน';
    if (h < t.minHours) status = 'ต่ำกว่าขั้นต่ำ';
    else if (h > t.maxHours) status = 'เกินสูงสุด';
    return { id: t.id, name: t.name, department: t.department, position: t.position, hours: h, minHours: t.minHours, maxHours: t.maxHours, perDay, subjects, groups, status, unavailable: t.unavailable };
  });
  const groupSummary = dataset.groups.map((g) => {
    const ls = L.filter((l) => l.groupIds.includes(g.id));
    const perDay = days.map((_, i) => ls.filter((l) => l.dayIndex === i).reduce((a, l) => a + l.periods, 0));
    const lastEnd = days.map((_, i) => {
      const dl = ls.filter((l) => l.dayIndex === i);
      return dl.length ? dl.map((l) => l.end).sort().pop() : '-';
    });
    return { id: g.id, name: g.name, level: g.level, students: g.students, advisor: tById.get(g.advisor)?.name || '-', hours: ls.reduce((a, l) => a + l.periods, 0), perDay, lastEnd };
  });
  const totalSlots = result.timeModel.days.length * result.timeModel.periods.length;
  const roomSummary = dataset.rooms.map((r) => {
    const ls = L.filter((l) => l.roomId === r.id);
    const h = ls.reduce((a, l) => a + l.periods, 0);
    return { id: r.id, name: r.name, type: r.type, hours: h, usage: totalSlots ? Math.round((h / totalSlots) * 100) : 0 };
  });

  const hardFailed = checks.filter((c) => c.type === 'hard' && !c.ok).length;
  const softFailed = checks.filter((c) => c.type === 'soft' && !c.ok).length;
  return { checks, hardFailed, softFailed, teacherSummary, groupSummary, roomSummary };
}
