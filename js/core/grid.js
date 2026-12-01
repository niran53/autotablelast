// สร้างโครงตารางเวลา (วัน x คาบ) สำหรับแสดงผลบนเว็บ ส่งออก Excel และ PDF

/** คอลัมน์ของตาราง: คาบเรียน และช่องพัก (เมื่อช่วงเวลาไม่ต่อเนื่อง) */
export function gridColumns(timeModel, lastUsed = Infinity) {
  const cols = [];
  timeModel.periods.forEach((p, i) => {
    // ซ่อนคาบหลังเวลาที่ควรเลิกถ้าไม่มีการใช้งานจริง
    if (p.late && i > lastUsed) return;
    if (i > 0 && timeModel.periods[i - 1].segment !== p.segment) {
      const prev = timeModel.periods[i - 1];
      const isLunch = timeModel.lunch && timeModel.lunch.start === prev.end;
      cols.push({ type: 'break', label: isLunch ? 'พักกลางวัน' : 'พัก', start: prev.end, end: p.start });
    }
    cols.push({ type: 'period', index: i, number: i + 1, start: p.start, end: p.end, late: p.late });
  });
  return cols;
}

/**
 * view: 'group' | 'teacher' | 'room'
 * id: รหัสของกลุ่ม/ครู/ห้อง
 */
export function buildGrid(result, view, id) {
  const tm = result.timeModel;
  let lastUsed = -1;
  for (const l of result.lessons) if (l.placed) lastUsed = Math.max(lastUsed, l.startPeriod + l.periods - 1);
  const cols = gridColumns(tm, lastUsed);
  const match = (l) => {
    if (!l.placed) return false;
    if (view === 'group') return l.groupIds.includes(id);
    if (view === 'teacher') return l.teacherIds.includes(id);
    if (view === 'room') return l.roomId === id;
    return true;
  };
  const lessons = result.lessons.filter(match);
  const rows = tm.days.map((day, di) => {
    const cells = [];
    let c = 0;
    while (c < cols.length) {
      const col = cols[c];
      if (col.type === 'break') {
        cells.push({ type: 'break', col: c, span: 1, label: col.label });
        c += 1;
        continue;
      }
      const here = lessons.filter((l) => l.dayIndex === di && l.startPeriod === col.index);
      if (here.length) {
        const len = Math.max(...here.map((l) => l.periods));
        // นับจำนวนคอลัมน์ที่ครอบคลุม (ไม่ข้ามช่องพัก เพราะคาบหนึ่งไม่ข้ามพักเที่ยง)
        cells.push({ type: 'lesson', col: c, span: len, lessons: here });
        c += len;
      } else {
        // คาบที่ถูกครอบคลุมด้วยคาบก่อนหน้าแล้ว จะไม่เข้ามาที่นี่
        cells.push({ type: 'empty', col: c, span: 1 });
        c += 1;
      }
    }
    return { day, dayIndex: di, cells };
  });
  return { columns: cols, rows, lessons };
}

/**
 * ข้อความ 2 บรรทัด (บรรทัดผู้สอน/กลุ่ม และบรรทัดสถานที่) ตามมุมมอง
 * วิชาเรียนรวม (เช่น ลูกเสือ) แสดงแบบย่อ: เฉพาะครูที่ปรึกษาของกลุ่มที่ดูอยู่ และจำนวนกลุ่มที่เรียนรวม
 */
export function lessonMetaLines(l, view, id) {
  const withPos = (i) => (l.teacherPositions[i] ? `${l.teacherNames[i]} (${l.teacherPositions[i]})` : l.teacherNames[i]);
  const aligned = l.teacherIds.length === l.groupIds.length; // ครูที่ปรึกษาเรียงตามกลุ่ม
  const n = l.groupIds.length;
  if (l.combined && n > 1) {
    const place = `${String(l.roomName || '').replace(/\s*\(?เรียนรวม\)?\s*/g, '').trim() || 'สถานที่รวม'} (เรียนรวม ${n} กลุ่ม)`;
    if (view === 'group') {
      const gi = l.groupIds.indexOf(id);
      const t = aligned && gi >= 0 ? l.teacherNames[gi] : l.teacherNames.length === 1 ? l.teacherNames[0] : 'ครูที่ปรึกษาประจำกลุ่ม';
      return [`ครูที่ปรึกษา: ${t}`, place];
    }
    if (view === 'teacher') {
      const ti = l.teacherIds.indexOf(id);
      const g = aligned && ti >= 0 ? l.groupNames[ti] : '';
      return [g ? `ดูแลกลุ่ม ${g}` : `เรียนรวม ${n} กลุ่ม`, place];
    }
    return [`เรียนรวม ${n} กลุ่ม`, `ครูที่ปรึกษา ${l.teacherNames.length} คน`];
  }
  if (view === 'group') return [l.teacherNames.map((_, i) => withPos(i)).join(', '), l.roomName];
  if (view === 'teacher') return [l.groupNames.join(', '), l.roomName];
  return [l.groupNames.join(', '), l.teacherNames.join(', ')];
}

/** ข้อความในช่องตามมุมมอง (ใช้กับ Excel และ PDF) */
export function cellLines(lesson, view, id) {
  return [lesson.subjectName, ...lessonMetaLines(lesson, view, id), `${lesson.start}-${lesson.end} น.`];
}

export function categoryClass(category) {
  const c = String(category || '');
  if (/สามัญ|ทั่วไป|พื้นฐาน/.test(c)) return 'cat-general';
  if (/กิจกรรม|ลูกเสือ/.test(c)) return 'cat-activity';
  if (/ชีพ|เฉพาะ|ทวิ/.test(c)) return 'cat-vocational';
  return 'cat-other';
}
