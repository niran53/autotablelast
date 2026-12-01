// ตัวจัดตารางสอนอัตโนมัติ
// วิธีการ: 1) สร้างตารางเริ่มต้นแบบเลือกคาบที่จัดยากที่สุดก่อน (MRV) พร้อมสุ่มเล็กน้อย
//          2) ปรับปรุงด้วยการค้นหาเฉพาะที่ (ย้ายคาบ สลับคาบ เปลี่ยนครู ดันคาบที่ค้างลงตาราง)
//          3) เริ่มใหม่หลายรอบภายในเวลาที่กำหนด แล้วเก็บผลที่ดีที่สุด
// ไฟล์นี้ไม่ใช้ DOM จึงรันได้ทั้งใน Web Worker และ Node.js (ใช้ทดสอบ)
import { buildTimeModel, canonicalDay, rangeToPeriods, periodsOverlapping } from '../core/time.js';
import { eligibleTeachers, subjectGroups, normName } from '../core/model.js';

// น้ำหนักคะแนนโทษ (ยิ่งน้อยยิ่งดี)
export const WEIGHTS = {
  unplacedHour: 10000, // คาบที่ยังจัดไม่ได้
  minHourDeficit: 2000, // ครูได้ชั่วโมงไม่ถึงขั้นต่ำ
  maxHourExcess: 2000, // ครูได้ชั่วโมงเกินสูงสุด
  missingDailyDay: 2000, // ครูที่ต้องสอนทุกวันแต่มีวันที่ไม่มีคาบ
  lateStart: 2000, // กลุ่มเรียนไม่ได้เริ่มเรียนคาบแรกของวัน
  lateHour: 40, // เรียนเลยเวลาที่ไม่ควรเกิน (ต่อกลุ่มต่อชั่วโมง)
  avoidHour: 30, // สอนในเวลาที่ครูขอเลี่ยง
  extraSplit: 25, // วิชาที่ถูกฉีกเป็นหลายช่วงเกินจำเป็น
  splitSameDay: 6, // ช่วงย่อยของวิชาเดียวกันอยู่วันเดียวกันแต่ไม่ติดกัน
  balance: 4, // ชั่วโมงสอนของครูกลุ่มเดียวกันต่างกัน (ต่อชั่วโมงส่วนต่าง)
  groupGap: 2, // ช่องว่างระหว่างคาบของนักเรียนในวันเดียวกัน
  teacherGap: 0.5, // ช่องว่างระหว่างคาบของครู
  roomChange: 1, // วิชาเดียวกันใช้คนละห้อง
};

function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** เตรียมโจทย์ในรูปแบบดัชนีตัวเลข เพื่อให้ค้นหาได้เร็ว */
export function prepareProblem(dataset) {
  const tm = buildTimeModel(dataset.settings);
  const { D, P } = tm;
  const DP = D * P;
  const errors = [];
  const dayIndex = (name) => {
    const c = canonicalDay(name) || name;
    return tm.days.findIndex((d) => (canonicalDay(d) || d) === c);
  };

  const teachers = dataset.teachers.map((t, idx) => {
    const hard = new Uint8Array(DP);
    const soft = new Uint8Array(DP);
    for (const u of t.unavailable || []) {
      const d = dayIndex(u.day);
      if (d < 0) continue;
      for (const p of periodsOverlapping(tm, u.start, u.end)) hard[d * P + p] = 1;
    }
    for (const u of t.avoid || []) {
      const d = dayIndex(u.day);
      if (d < 0) continue;
      for (const p of periodsOverlapping(tm, u.start, u.end)) soft[d * P + p] = 1;
    }
    return { ...t, idx, hard, soft, min: t.minHours || 0, max: t.maxHours ?? 40 };
  });
  const tIndex = new Map(teachers.map((t) => [t.id, t.idx]));
  const groups = dataset.groups.map((g, idx) => ({ ...g, idx, advisorIdx: tIndex.has(g.advisor) ? tIndex.get(g.advisor) : -1 }));
  const gIndex = new Map(groups.map((g) => [g.id, g.idx]));
  const rooms = dataset.rooms.map((r, idx) => ({ ...r, idx }));

  // กลุ่มครูที่ควรได้ชั่วโมงใกล้เคียงกัน: แผนกเดียวกัน + ตำแหน่งเดียวกัน
  const balanceSets = new Map();
  for (const t of teachers) {
    if (!t.position) continue;
    const key = `${normName(t.department)}|${normName(t.position)}`;
    if (!balanceSets.has(key)) balanceSets.set(key, []);
    balanceSets.get(key).push(t.idx);
  }

  // ความยาวต่อเนื่องสูงสุดในหนึ่งช่วง (เช้า/บ่าย)
  const segLen = new Map();
  for (const p of tm.periods) segLen.set(p.segment, (segLen.get(p.segment) || 0) + 1);
  const maxSeg = Math.max(1, ...segLen.values());
  const preferredSegLen = new Map();
  for (const p of tm.periods) if (!p.late) preferredSegLen.set(p.segment, (preferredSegLen.get(p.segment) || 0) + 1);
  const maxPrefSeg = Math.max(1, ...(preferredSegLen.size ? preferredSegLen.values() : [maxSeg]));

  const validStarts = [];
  for (let L = 0; L <= P; L += 1) {
    const arr = [];
    if (L > 0) {
      for (let p = 0; p + L <= P; p += 1) {
        if (tm.periods[p].segment === tm.periods[p + L - 1].segment) arr.push(p);
      }
    }
    validStarts.push(arr);
  }

  const units = [];
  const chunks = [];
  const splitLengths = (h) => {
    // แบ่งให้น้อยก้อนที่สุด โดยแต่ละก้อนไม่เกินช่วงเช้า/บ่ายที่ไม่เลยเวลา
    const size = Math.min(maxPrefSeg, maxSeg);
    const n = Math.ceil(h / size);
    const base = Math.floor(h / n);
    const out = [];
    let rest = h - base * n;
    for (let i = 0; i < n; i += 1) {
      out.push(base + (rest > 0 ? 1 : 0));
      rest -= 1;
    }
    return out;
  };

  for (const s of dataset.subjects) {
    if (!s.periods) continue;
    const gIdxs = subjectGroups(dataset, s).map((id) => gIndex.get(id)).filter((x) => x !== undefined);
    if (!gIdxs.length) continue;
    const elig = eligibleTeachers(dataset, s).map((id) => tIndex.get(id)).filter((x) => x !== undefined);
    const roomIdxs = s.roomTypeKey ? rooms.filter((r) => r.typeKey === s.roomTypeKey).map((r) => r.idx) : [];

    // เวลาตายตัว
    const fixedSlots = [];
    for (const f of s.fixedTime || []) {
      const d = dayIndex(f.day);
      const rg = rangeToPeriods(tm, f.start, f.end);
      if (d < 0 || !rg) errors.push(`วิชา ${s.name}: เวลาที่กำหนด ${f.day} ${f.start}-${f.end} ไม่ตรงกับคาบเรียนในตั้งค่า`);
      else fixedSlots.push({ d, p: rg.start, len: rg.count });
    }

    const groupSets = s.combined ? [gIdxs] : gIdxs.map((g) => [g]);
    for (const gs of groupSets) {
      let fixedTeachers = null;
      if (s.advisorOnly) {
        fixedTeachers = [...new Set(gs.map((g) => groups[g].advisorIdx).filter((x) => x >= 0))];
        if (!fixedTeachers.length) {
          errors.push(`วิชา ${s.name}: ไม่มีครูที่ปรึกษาสำหรับกลุ่ม ${gs.map((g) => groups[g].name).join(', ')}`);
          continue;
        }
      } else if (elig.length === 0) {
        errors.push(`วิชา ${s.name}: ไม่มีครูผู้สอน`);
        continue;
      }
      const students = gs.reduce((a, g) => a + (groups[g].students || 0), 0);
      const rIdxs = roomIdxs.filter((r) => !rooms[r].capacity || rooms[r].capacity >= students);
      if (s.roomTypeKey && !rIdxs.length) {
        errors.push(`วิชา ${s.name}: ไม่มีห้อง${s.roomType}ที่จุนักเรียน ${students} คนได้`);
        continue;
      }
      const u = {
        idx: units.length,
        subject: s,
        groups: gs,
        hours: s.periods,
        eligible: fixedTeachers ? [] : elig,
        fixedTeachers,
        teacher: -1,
        rooms: rIdxs,
        needsRoom: !!s.roomTypeKey,
        chunkIds: [],
        minChunks: 0,
        isFixed: fixedSlots.length > 0,
      };
      units.push(u);
      const lengths = fixedSlots.length ? fixedSlots.map((f) => f.len) : splitLengths(s.periods);
      u.minChunks = lengths.length;
      lengths.forEach((len, i) => {
        const c = { id: chunks.length, unit: u.idx, len, d: -1, p: -1, room: -1, fixed: fixedSlots[i] || null };
        chunks.push(c);
        u.chunkIds.push(c.id);
      });
    }
  }

  return { dataset, tm, D, P, DP, teachers, groups, rooms, units, chunks, validStarts, balanceSets: [...balanceSets.values()].filter((x) => x.length > 1), errors };
}

/** สถานะการจัดหนึ่งครั้ง (ตารางการใช้งานของกลุ่ม ครู ห้อง) */
class State {
  constructor(prob, rand) {
    this.prob = prob;
    this.rand = rand;
    const { DP, groups, teachers, rooms } = prob;
    this.gBusy = new Int32Array(groups.length * DP).fill(-1);
    this.tBusy = new Int32Array(teachers.length * DP).fill(-1);
    this.rBusy = new Int32Array(Math.max(1, rooms.length) * DP).fill(-1);
    this.load = new Float64Array(teachers.length); // ชั่วโมงที่ผูกกับครู (ตามหน่วยวิชาที่ได้รับ)
    this.units = prob.units.map((u) => ({ teacher: -1, placed: 0 }));
    this.chunks = prob.chunks.map((c) => ({ ...c }));
    this.unitChunks = prob.units.map((u) => u.chunkIds.slice());
    for (const u of prob.units) if (u.fixedTeachers) for (const t of u.fixedTeachers) this.load[t] += u.hours;
  }

  teachersOf(uIdx, override = -2) {
    const u = this.prob.units[uIdx];
    if (u.fixedTeachers) return u.fixedTeachers;
    const t = override !== -2 ? override : this.units[uIdx].teacher;
    return t >= 0 ? [t] : [];
  }

  setTeacher(uIdx, t) {
    const u = this.prob.units[uIdx];
    if (u.fixedTeachers) return;
    const cur = this.units[uIdx].teacher;
    if (cur === t) return;
    if (cur >= 0) this.load[cur] -= u.hours;
    if (t >= 0) this.load[t] += u.hours;
    this.units[uIdx].teacher = t;
  }

  /** ตรวจว่าวางช่วงคาบนี้ได้หรือไม่ (ไม่สนห้อง) */
  freeFor(c, d, p, teachers) {
    const { P, DP } = this.prob;
    const u = this.prob.units[c.unit];
    const base = d * P + p;
    for (let k = 0; k < c.len; k += 1) {
      const slot = base + k;
      for (const g of u.groups) if (this.gBusy[g * DP + slot] !== -1) return false;
      for (const t of teachers) {
        if (this.tBusy[t * DP + slot] !== -1) return false;
        if (this.prob.teachers[t].hard[slot]) return false;
      }
    }
    return true;
  }

  roomFree(r, d, p, len) {
    const { P, DP } = this.prob;
    const base = r * DP + d * P + p;
    for (let k = 0; k < len; k += 1) if (this.rBusy[base + k] !== -1) return false;
    return true;
  }

  pickRoom(c, d, p) {
    const u = this.prob.units[c.unit];
    if (!u.needsRoom) return -1;
    // ใช้ห้องเดิมของวิชานี้ก่อน
    for (const cid of this.unitChunks[c.unit]) {
      const o = this.chunks[cid];
      if (o.id !== c.id && o.room >= 0 && this.roomFree(o.room, d, p, c.len)) return o.room;
    }
    const n = u.rooms.length;
    const off = Math.floor(this.rand() * n);
    for (let i = 0; i < n; i += 1) {
      const r = u.rooms[(i + off) % n];
      if (this.roomFree(r, d, p, c.len)) return r;
    }
    return -2; // ไม่มีห้องว่าง
  }

  place(cid, d, p, room) {
    const c = this.chunks[cid];
    const { P, DP } = this.prob;
    const teachers = this.teachersOf(c.unit);
    const base = d * P + p;
    const u = this.prob.units[c.unit];
    for (let k = 0; k < c.len; k += 1) {
      const slot = base + k;
      for (const g of u.groups) this.gBusy[g * DP + slot] = cid;
      for (const t of teachers) this.tBusy[t * DP + slot] = cid;
      if (room >= 0) this.rBusy[room * DP + slot] = cid;
    }
    c.d = d;
    c.p = p;
    c.room = room;
    this.units[c.unit].placed += 1;
  }

  unplace(cid) {
    const c = this.chunks[cid];
    if (c.d < 0) return;
    const { P, DP } = this.prob;
    const teachers = this.teachersOf(c.unit);
    const base = c.d * P + c.p;
    const u = this.prob.units[c.unit];
    for (let k = 0; k < c.len; k += 1) {
      const slot = base + k;
      for (const g of u.groups) if (this.gBusy[g * DP + slot] === cid) this.gBusy[g * DP + slot] = -1;
      for (const t of teachers) if (this.tBusy[t * DP + slot] === cid) this.tBusy[t * DP + slot] = -1;
      if (c.room >= 0 && this.rBusy[c.room * DP + slot] === cid) this.rBusy[c.room * DP + slot] = -1;
    }
    c.d = -1;
    c.p = -1;
    c.room = -1;
    this.units[c.unit].placed -= 1;
  }

  /** แยกช่วงคาบที่ยาวเป็นสองช่วง (ใช้เมื่อวางแบบต่อเนื่องไม่ได้จริง ๆ) */
  splitChunk(cid) {
    const c = this.chunks[cid];
    if (c.len < 2 || c.fixed) return false;
    const a = Math.ceil(c.len / 2);
    const b = c.len - a;
    if (c.d >= 0) this.unplace(cid);
    c.len = a;
    const nc = { id: this.chunks.length, unit: c.unit, len: b, d: -1, p: -1, room: -1, fixed: null };
    this.chunks.push(nc);
    this.unitChunks[c.unit].push(nc.id);
    // ขยายพื้นที่สำรองไม่จำเป็น เพราะใช้ id เป็นค่าใน Int32Array
    return nc.id;
  }

  teacherDayCount(t, d) {
    const { P, DP } = this.prob;
    let n = 0;
    const base = t * DP + d * P;
    for (let p = 0; p < P; p += 1) if (this.tBusy[base + p] !== -1) n += 1;
    return n;
  }

  /** รายการตำแหน่งที่วางได้ พร้อมคะแนนโทษเฉพาะที่ */
  candidates(cid, { countOnly = false, limit = Infinity, teacherOverride = -2 } = {}) {
    const c = this.chunks[cid];
    const prob = this.prob;
    const u = prob.units[c.unit];
    const { P, D, tm } = prob;
    let teacherSets;
    if (u.fixedTeachers) teacherSets = [u.fixedTeachers];
    else if (teacherOverride >= 0) teacherSets = [[teacherOverride]];
    else if (this.units[c.unit].teacher >= 0) teacherSets = [[this.units[c.unit].teacher]];
    else teacherSets = u.eligible.filter((t) => this.load[t] + u.hours <= prob.teachers[t].max).map((t) => [t]);

    const out = [];
    let count = 0;
    const positions = c.fixed ? [{ d: c.fixed.d, p: c.fixed.p }] : null;
    for (const ts of teacherSets) {
      const iter = positions || [];
      if (!positions) {
        for (let d = 0; d < D; d += 1) for (const p of prob.validStarts[c.len]) iter.push({ d, p });
      }
      for (const { d, p } of iter) {
        if (!this.freeFor(c, d, p, ts)) continue;
        let room = -1;
        if (u.needsRoom) {
          room = this.pickRoom(c, d, p);
          if (room === -2) continue;
        }
        count += 1;
        if (countOnly) {
          if (count >= limit) return count;
          continue;
        }
        out.push({ d, p, room, teacher: u.fixedTeachers ? -1 : ts[0], cost: this.localCost(c, d, p, room, ts) });
      }
    }
    return countOnly ? count : out;
  }

  localCost(c, d, p, room, ts) {
    const prob = this.prob;
    const { P, DP, tm } = prob;
    const u = prob.units[c.unit];
    let cost = 0;
    for (let k = 0; k < c.len; k += 1) {
      const slot = d * P + p + k;
      if (tm.periods[p + k].late) cost += WEIGHTS.lateHour * u.groups.length;
      for (const t of ts) if (prob.teachers[t].soft[slot]) cost += WEIGHTS.avoidHour;
    }
    for (const t of ts) {
      const T = prob.teachers[t];
      if (T.teachDaily && this.teacherDayCount(t, d) === 0) cost -= 60;
      if (!u.fixedTeachers && this.units[c.unit].teacher < 0) {
        // สมดุลภาระงาน: ให้ครูที่ยังได้ชั่วโมงน้อยเมื่อเทียบกับเป้าหมายก่อน
        const target = this.targets ? this.targets[t] : (T.min + T.max) / 2;
        cost += 6 * (this.load[t] + u.hours - target);
        if (this.load[t] < T.min) cost -= 20;
      }
    }
    // ช่องว่างของนักเรียน: เน้นให้คาบติดกับคาบที่มีอยู่แล้วในวันนั้น
    for (const g of u.groups) {
      const base = g * DP + d * P;
      if (prob.dataset.settings.startEveryDay !== false && this.gBusy[base] === -1) cost += p === 0 ? -50 : 3;
      let any = false;
      let adj = false;
      for (let q = 0; q < P; q += 1) {
        if (this.gBusy[base + q] !== -1) {
          any = true;
          if (q === p - 1 || q === p + c.len) adj = true;
        }
      }
      if (any && !adj) cost += 4;
      // วันนั้นหนักเกินไป
      let dayLoad = 0;
      for (let q = 0; q < P; q += 1) if (this.gBusy[base + q] !== -1) dayLoad += 1;
      if (dayLoad + c.len > 8) cost += 10 * (dayLoad + c.len - 8);
    }
    // ช่วงย่อยของวิชาเดียวกันไม่ควรอยู่วันเดียวกัน
    for (const cid of this.unitChunks[c.unit]) {
      const o = this.chunks[cid];
      if (o.id !== c.id && o.d === d) cost += 8;
      if (o.id !== c.id && o.room >= 0 && room >= 0 && o.room !== room) cost += 1;
    }
    cost += this.rand() * 3;
    return cost;
  }

  snapshot() {
    return {
      chunks: this.chunks.map((c) => ({ id: c.id, unit: c.unit, len: c.len, d: c.d, p: c.p, room: c.room, fixed: c.fixed })),
      teachers: this.units.map((u) => u.teacher),
    };
  }
}

/** คำนวณคะแนนโทษทั้งหมดของสถานะปัจจุบัน */
export function evaluate(st) {
  const prob = st.prob;
  const { D, P, DP, tm, teachers, groups } = prob;
  const parts = { unplaced: 0, minDeficit: 0, maxExcess: 0, missingDays: 0, lateStart: 0, late: 0, avoid: 0, extraSplit: 0, splitSameDay: 0, balance: 0, groupGap: 0, teacherGap: 0, roomChange: 0 };
  const taught = new Float64Array(teachers.length);

  for (const c of st.chunks) {
    const u = prob.units[c.unit];
    if (c.d < 0) {
      parts.unplaced += c.len * u.groups.length;
      continue;
    }
    const ts = st.teachersOf(c.unit);
    for (const t of ts) taught[t] += c.len;
    for (let k = 0; k < c.len; k += 1) {
      if (tm.periods[c.p + k].late) parts.late += u.groups.length;
      const slot = c.d * P + c.p + k;
      for (const t of ts) if (teachers[t].soft[slot]) parts.avoid += 1;
    }
  }
  for (const u of prob.units) {
    const ids = st.unitChunks[u.idx];
    const placed = ids.map((id) => st.chunks[id]).filter((c) => c.d >= 0);
    // นับจำนวนช่วงจริง (ช่วงที่ติดกันในวันเดียวกันนับเป็นช่วงเดียว)
    const byDay = new Map();
    for (const c of placed) {
      if (!byDay.has(c.d)) byDay.set(c.d, []);
      byDay.get(c.d).push(c);
    }
    let blocks = 0;
    for (const list of byDay.values()) {
      list.sort((a, b) => a.p - b.p);
      let b = 1;
      for (let i = 1; i < list.length; i += 1) {
        const prev = list[i - 1];
        const contiguous = prev.p + prev.len === list[i].p && tm.periods[prev.p + prev.len - 1].segment === tm.periods[list[i].p].segment;
        if (!contiguous) {
          b += 1;
          parts.splitSameDay += 1;
        }
      }
      blocks += b;
    }
    if (blocks > u.minChunks) parts.extraSplit += blocks - u.minChunks;
    const roomsUsed = new Set(placed.filter((c) => c.room >= 0).map((c) => c.room));
    if (roomsUsed.size > 1) parts.roomChange += roomsUsed.size - 1;
  }
  for (const t of teachers) {
    const h = taught[t.idx];
    if (h < t.min) parts.minDeficit += t.min - h;
    if (h > t.max) parts.maxExcess += h - t.max;
    let teachDays = 0;
    for (let d = 0; d < D; d += 1) {
      const base = t.idx * DP + d * P;
      let first = -1;
      let last = -1;
      let n = 0;
      for (let p = 0; p < P; p += 1) {
        if (st.tBusy[base + p] !== -1) {
          if (first < 0) first = p;
          last = p;
          n += 1;
        }
      }
      if (n > 0) {
        teachDays += 1;
        parts.teacherGap += last - first + 1 - n;
      }
    }
    if (t.teachDaily) parts.missingDays += D - teachDays;
  }
  for (const set of prob.balanceSets) {
    let mn = Infinity;
    let mx = -Infinity;
    for (const t of set) {
      mn = Math.min(mn, taught[t]);
      mx = Math.max(mx, taught[t]);
    }
    parts.balance += Math.max(0, mx - mn - 1); // ต่างกันไม่เกิน 1 ชม. ถือว่าเท่ากัน
  }
  for (const g of groups) {
    for (let d = 0; d < D; d += 1) {
      const base = g.idx * DP + d * P;
      let first = -1;
      let last = -1;
      let n = 0;
      for (let p = 0; p < P; p += 1) {
        if (st.gBusy[base + p] !== -1) {
          if (first < 0) first = p;
          last = p;
          n += 1;
        }
      }
      if (n > 0) parts.groupGap += last - first + 1 - n;
      if (prob.dataset.settings.startEveryDay !== false && st.gBusy[base] === -1) parts.lateStart += 1;
    }
  }
  const hard = parts.unplaced * WEIGHTS.unplacedHour + parts.minDeficit * WEIGHTS.minHourDeficit + parts.maxExcess * WEIGHTS.maxHourExcess + parts.missingDays * WEIGHTS.missingDailyDay + parts.lateStart * WEIGHTS.lateStart;
  const soft = parts.late * WEIGHTS.lateHour + parts.avoid * WEIGHTS.avoidHour + parts.extraSplit * WEIGHTS.extraSplit + parts.splitSameDay * WEIGHTS.splitSameDay + parts.balance * WEIGHTS.balance + parts.groupGap * WEIGHTS.groupGap + parts.teacherGap * WEIGHTS.teacherGap + parts.roomChange * WEIGHTS.roomChange;
  return { total: hard + soft, hard, soft, parts, taught };
}

/** คำนวณเป้าหมายชั่วโมงของครูแต่ละคนแบบเติมน้ำ (ให้ใกล้เคียงกันภายใต้ขั้นต่ำ/สูงสุด) */
function computeTargets(prob, rand) {
  const load = new Float64Array(prob.teachers.length);
  for (const u of prob.units) if (u.fixedTeachers) for (const t of u.fixedTeachers) load[t] += u.hours;
  const flex = prob.units.filter((u) => !u.fixedTeachers).sort((a, b) => b.hours - a.hours || a.eligible.length - b.eligible.length || rand() - 0.5);
  for (const u of flex) {
    let best = -1;
    let bestV = Infinity;
    for (const t of u.eligible) {
      const T = prob.teachers[t];
      if (load[t] + u.hours > T.max) continue;
      const deficit = load[t] < T.min ? -1000 + load[t] - T.min : 0;
      const v = deficit + load[t] + u.hours + rand() * 0.5;
      if (v < bestV) {
        bestV = v;
        best = t;
      }
    }
    if (best < 0) best = u.eligible[Math.floor(rand() * u.eligible.length)];
    load[best] += u.hours;
  }
  return load;
}

function construct(st, prob, rand, useMRV) {
  // วางคาบที่กำหนดเวลาตายตัวก่อน
  const pending = [];
  for (const c of st.chunks) {
    if (c.fixed) {
      const u = prob.units[c.unit];
      if (!u.fixedTeachers && st.units[c.unit].teacher < 0) {
        // เลือกครูที่ว่างในเวลานั้น
        const options = u.eligible.filter((t) => st.load[t] + u.hours <= prob.teachers[t].max);
        const ok = options.filter((t) => st.freeFor(c, c.fixed.d, c.fixed.p, [t]));
        const t = (ok.length ? ok : options)[Math.floor(rand() * (ok.length || options.length || 1))];
        if (t !== undefined) st.setTeacher(c.unit, t);
      }
      const ts = st.teachersOf(c.unit);
      if (st.freeFor(c, c.fixed.d, c.fixed.p, ts)) {
        const room = st.pickRoom(c, c.fixed.d, c.fixed.p);
        if (room !== -2) st.place(c.id, c.fixed.d, c.fixed.p, room);
      }
    } else pending.push(c.id);
  }

  // ลำดับความยาก: ยาวก่อน ครูเลือกได้น้อยก่อน
  const difficulty = (cid) => {
    const c = st.chunks[cid];
    const u = prob.units[c.unit];
    const tOpts = u.fixedTeachers ? 1 : Math.max(1, u.eligible.length);
    const rOpts = u.needsRoom ? u.rooms.length : 4;
    return c.len * 10 + u.groups.length * 5 - tOpts * 2 - rOpts + rand();
  };
  if (!useMRV) pending.sort((a, b) => difficulty(b) - difficulty(a));

  const unplaced = [];
  while (pending.length) {
    let pickIdx = 0;
    if (useMRV) {
      let bestCount = Infinity;
      for (let i = 0; i < pending.length; i += 1) {
        const n = st.candidates(pending[i], { countOnly: true, limit: bestCount }) - difficulty(pending[i]) * 0.001;
        if (n < bestCount) {
          bestCount = n;
          pickIdx = i;
        }
      }
    }
    const cid = pending.splice(pickIdx, 1)[0];
    const cands = st.candidates(cid);
    if (!cands.length) {
      const c = st.chunks[cid];
      if (prob.dataset.settings.allowSplit && c.len > 1) {
        const nid = st.splitChunk(cid);
        pending.push(cid, nid);
        continue;
      }
      unplaced.push(cid);
      continue;
    }
    cands.sort((a, b) => a.cost - b.cost);
    const k = Math.min(cands.length, 3);
    const pick = cands[Math.floor(rand() * rand() * k)];
    if (pick.teacher >= 0 && st.units[st.chunks[cid].unit].teacher < 0) st.setTeacher(st.chunks[cid].unit, pick.teacher);
    st.place(cid, pick.d, pick.p, pick.room);
  }
  return unplaced;
}

/** ปรับปรุงตารางด้วยการค้นหาเฉพาะที่ (simulated annealing แบบเบา) */
function improve(st, prob, rand, deadline, onTick) {
  let cur = evaluate(st);
  let best = cur;
  let bestSnap = st.snapshot();
  let iter = 0;
  let temp = 30;
  let lastImprove = 0;
  const stuck = new Map();

  const placedNonFixed = () => st.chunks.filter((c) => c.d >= 0 && !c.fixed);

  // ทำธุรกรรม: จำสถานะของคาบ/หน่วยที่แตะต้อง เพื่อย้อนกลับได้
  const begin = () => ({ chunks: new Map(), units: new Map() });
  const touchChunk = (tx, cid) => {
    if (!tx.chunks.has(cid)) {
      const c = st.chunks[cid];
      tx.chunks.set(cid, { d: c.d, p: c.p, room: c.room });
    }
  };
  const touchUnit = (tx, uIdx) => {
    if (!tx.units.has(uIdx)) tx.units.set(uIdx, st.units[uIdx].teacher);
  };
  const rollback = (tx) => {
    for (const cid of tx.chunks.keys()) st.unplace(cid);
    for (const [uIdx, t] of tx.units) st.setTeacher(uIdx, t);
    for (const [cid, s] of tx.chunks) if (s.d >= 0) st.place(cid, s.d, s.p, s.room);
  };

  const moveRelocate = (tx) => {
    const list = placedNonFixed();
    if (!list.length) return false;
    const c = list[Math.floor(rand() * list.length)];
    touchChunk(tx, c.id);
    st.unplace(c.id);
    const cands = st.candidates(c.id);
    if (!cands.length) return false;
    cands.sort((a, b) => a.cost - b.cost);
    const pick = rand() < 0.5 ? cands[Math.floor(rand() * cands.length)] : cands[Math.floor(rand() * Math.min(3, cands.length))];
    st.place(c.id, pick.d, pick.p, pick.room);
    return true;
  };

  const moveSwap = (tx) => {
    const list = placedNonFixed().filter((c) => prob.units[c.unit].groups.length === 1);
    if (list.length < 2) return false;
    const a = list[Math.floor(rand() * list.length)];
    const g = prob.units[a.unit].groups[0];
    const mates = list.filter((c) => c.id !== a.id && c.len === a.len && prob.units[c.unit].groups[0] === g && c.unit !== a.unit);
    if (!mates.length) return false;
    const b = mates[Math.floor(rand() * mates.length)];
    touchChunk(tx, a.id);
    touchChunk(tx, b.id);
    const pa = { d: a.d, p: a.p };
    const pb = { d: b.d, p: b.p };
    st.unplace(a.id);
    st.unplace(b.id);
    if (!st.freeFor(a, pb.d, pb.p, st.teachersOf(a.unit))) return false;
    const ra = st.pickRoom(a, pb.d, pb.p);
    if (ra === -2) return false;
    st.place(a.id, pb.d, pb.p, ra);
    if (!st.freeFor(b, pa.d, pa.p, st.teachersOf(b.unit))) return false;
    const rb = st.pickRoom(b, pa.d, pa.p);
    if (rb === -2) return false;
    st.place(b.id, pa.d, pa.p, rb);
    return true;
  };

  const moveReteach = (tx) => {
    const options = prob.units.filter((u) => !u.fixedTeachers && u.eligible.length > 1);
    if (!options.length) return false;
    const u = options[Math.floor(rand() * options.length)];
    const curT = st.units[u.idx].teacher;
    const alts = u.eligible.filter((t) => t !== curT && st.load[t] + u.hours <= prob.teachers[t].max);
    if (!alts.length) return false;
    const nt = alts[Math.floor(rand() * alts.length)];
    const ids = st.unitChunks[u.idx];
    const placed = ids.filter((id) => st.chunks[id].d >= 0);
    for (const id of ids) touchChunk(tx, id);
    touchUnit(tx, u.idx);
    const prev = placed.map((id) => ({ id, d: st.chunks[id].d, p: st.chunks[id].p, room: st.chunks[id].room }));
    for (const id of placed) st.unplace(id);
    st.setTeacher(u.idx, nt);
    for (const pv of prev) {
      const c = st.chunks[pv.id];
      if (!c.fixed && !st.freeFor(c, pv.d, pv.p, [nt])) {
        const cands = st.candidates(pv.id);
        if (!cands.length) return false;
        cands.sort((a, b) => a.cost - b.cost);
        const pick = cands[0];
        st.place(pv.id, pick.d, pick.p, pick.room);
      } else if (c.fixed && !st.freeFor(c, pv.d, pv.p, [nt])) return false;
      else st.place(pv.id, pv.d, pv.p, pv.room);
    }
    return true;
  };

  // วางคาบที่ค้าง โดยดันคาบที่ขวางอยู่ออก (ejection)
  const moveInsert = (tx, unplacedIds) => {
    const cid = unplacedIds[Math.floor(rand() * unplacedIds.length)];
    const c = st.chunks[cid];
    const u = prob.units[c.unit];
    touchChunk(tx, cid);
    const cands = st.candidates(cid);
    if (cands.length) {
      cands.sort((a, b) => a.cost - b.cost);
      const pick = cands[0];
      if (pick.teacher >= 0 && st.units[c.unit].teacher < 0) {
        touchUnit(tx, c.unit);
        st.setTeacher(c.unit, pick.teacher);
      }
      st.place(cid, pick.d, pick.p, pick.room);
      return true;
    }
    // เลือกครู
    let ts = st.teachersOf(c.unit);
    if (!ts.length || (rand() < 0.3 && !u.fixedTeachers && u.eligible.length > 1 && st.unitChunks[c.unit].every((id) => st.chunks[id].d < 0))) {
      const opts = u.eligible.filter((t) => st.load[t] - (st.units[c.unit].teacher === t ? u.hours : 0) + u.hours <= prob.teachers[t].max);
      if (!opts.length) return false;
      const t = opts[Math.floor(rand() * opts.length)];
      touchUnit(tx, c.unit);
      st.setTeacher(c.unit, t);
      ts = [t];
    }
    const pos = c.fixed ? c.fixed : { d: Math.floor(rand() * prob.D), p: prob.validStarts[c.len][Math.floor(rand() * prob.validStarts[c.len].length)] };
    if (pos.p === undefined) return false;
    const { P, DP } = prob;
    const victims = new Set();
    for (let k = 0; k < c.len; k += 1) {
      const slot = pos.d * P + pos.p + k;
      for (const t of ts) {
        if (prob.teachers[t].hard[slot]) return false;
        const v = st.tBusy[t * DP + slot];
        if (v !== -1) victims.add(v);
      }
      for (const g of u.groups) {
        const v = st.gBusy[g * DP + slot];
        if (v !== -1) victims.add(v);
      }
    }
    let room = -1;
    if (u.needsRoom) {
      // เลือกห้องที่ต้องดันคาบออกน้อยที่สุด
      let bestR = -1;
      let bestN = Infinity;
      for (const r of u.rooms) {
        const vs = new Set();
        for (let k = 0; k < c.len; k += 1) {
          const v = st.rBusy[r * DP + pos.d * P + pos.p + k];
          if (v !== -1 && !victims.has(v)) vs.add(v);
        }
        if (vs.size < bestN) {
          bestN = vs.size;
          bestR = r;
        }
      }
      room = bestR;
      for (let k = 0; k < c.len; k += 1) {
        const v = st.rBusy[room * DP + pos.d * P + pos.p + k];
        if (v !== -1) victims.add(v);
      }
    }
    for (const v of victims) if (st.chunks[v].fixed) return false;
    for (const v of victims) {
      touchChunk(tx, v);
      st.unplace(v);
    }
    if (!st.freeFor(c, pos.d, pos.p, ts)) return false;
    st.place(cid, pos.d, pos.p, room);
    // ลองวางคาบที่ถูกดันออกกลับในตำแหน่งที่ดีที่สุด
    for (const v of victims) {
      const cands2 = st.candidates(v);
      if (cands2.length) {
        cands2.sort((a, b) => a.cost - b.cost);
        const pick = cands2[0];
        const vu = st.chunks[v].unit;
        if (pick.teacher >= 0 && st.units[vu].teacher < 0) {
          touchUnit(tx, vu);
          st.setTeacher(vu, pick.teacher);
        }
        st.place(v, pick.d, pick.p, pick.room);
      }
    }
    return true;
  };

  // ซ่อมวันที่ครูต้องสอนแต่ไม่มีคาบ: ย้ายคาบของครูคนนั้นไปวันที่ว่าง
  const moveFixDaily = (tx) => {
    const { D } = prob;
    const cands = [];
    for (const t of prob.teachers) {
      if (!t.teachDaily) continue;
      for (let d = 0; d < D; d += 1) if (st.teacherDayCount(t.idx, d) === 0) cands.push({ t: t.idx, d });
    }
    if (!cands.length) return false;
    const { t, d } = cands[Math.floor(rand() * cands.length)];
    const mine = st.chunks.filter((c) => c.d >= 0 && !c.fixed && st.teachersOf(c.unit).includes(t));
    if (!mine.length) return false;
    const c = mine[Math.floor(rand() * mine.length)];
    touchChunk(tx, c.id);
    st.unplace(c.id);
    const opts = st.candidates(c.id).filter((x) => x.d === d);
    if (!opts.length) {
      // ดันออกด้วยการแทรกในวันนั้น
      const pos = prob.validStarts[c.len];
      const p = pos[Math.floor(rand() * pos.length)];
      const { P, DP } = prob;
      const u = prob.units[c.unit];
      const ts = st.teachersOf(c.unit);
      const victims = new Set();
      for (let k = 0; k < c.len; k += 1) {
        const slot = d * P + p + k;
        for (const tt of ts) {
          if (prob.teachers[tt].hard[slot]) return false;
          const v = st.tBusy[tt * DP + slot];
          if (v !== -1) victims.add(v);
        }
        for (const g of u.groups) {
          const v = st.gBusy[g * DP + slot];
          if (v !== -1) victims.add(v);
        }
      }
      let room = -1;
      if (u.needsRoom) {
        room = u.rooms[Math.floor(rand() * u.rooms.length)];
        for (let k = 0; k < c.len; k += 1) {
          const v = st.rBusy[room * DP + d * P + p + k];
          if (v !== -1) victims.add(v);
        }
      }
      for (const v of victims) if (st.chunks[v].fixed) return false;
      for (const v of victims) {
        touchChunk(tx, v);
        st.unplace(v);
      }
      if (!st.freeFor(c, d, p, ts)) return false;
      st.place(c.id, d, p, room);
      for (const v of victims) {
        const c2 = st.candidates(v);
        if (c2.length) {
          c2.sort((a, b) => a.cost - b.cost);
          st.place(v, c2[0].d, c2[0].p, c2[0].room);
        }
      }
      return true;
    }
    opts.sort((a, b) => a.cost - b.cost);
    st.place(c.id, opts[0].d, opts[0].p, opts[0].room);
    return true;
  };

  // ซ่อมกลุ่มที่ไม่ได้เริ่มเรียนคาบแรก: ย้ายคาบของกลุ่มนั้นมาไว้คาบแรกของวัน (ดันคาบที่ขวางออก)
  const moveFixStart = (tx) => {
    const { D, P, DP } = prob;
    const holes = [];
    for (const g of prob.groups) for (let d = 0; d < D; d += 1) if (st.gBusy[g.idx * DP + d * P] === -1) holes.push({ g: g.idx, d });
    if (!holes.length) return false;
    const { g, d } = holes[Math.floor(rand() * holes.length)];
    const mine = st.chunks.filter((c) => c.d >= 0 && !c.fixed && prob.units[c.unit].groups.includes(g) && prob.units[c.unit].groups.length === 1);
    if (!mine.length) return false;
    const c = mine[Math.floor(rand() * mine.length)];
    if (!prob.validStarts[c.len].includes(0)) return false;
    touchChunk(tx, c.id);
    st.unplace(c.id);
    const u = prob.units[c.unit];
    const ts = st.teachersOf(c.unit);
    const victims = new Set();
    for (let k = 0; k < c.len; k += 1) {
      const slot = d * P + k;
      for (const t of ts) {
        if (prob.teachers[t].hard[slot]) return false;
        const v = st.tBusy[t * DP + slot];
        if (v !== -1) victims.add(v);
      }
      const v = st.gBusy[g * DP + slot];
      if (v !== -1) victims.add(v);
    }
    let room = -1;
    if (u.needsRoom) {
      room = st.chunks[c.id].room >= 0 ? -1 : -1;
      let bestN = Infinity;
      for (const r of u.rooms) {
        let n = 0;
        for (let k = 0; k < c.len; k += 1) if (st.rBusy[r * DP + d * P + k] !== -1) n += 1;
        if (n < bestN) {
          bestN = n;
          room = r;
        }
      }
      for (let k = 0; k < c.len; k += 1) {
        const v = st.rBusy[room * DP + d * P + k];
        if (v !== -1) victims.add(v);
      }
    }
    for (const v of victims) if (st.chunks[v].fixed) return false;
    for (const v of victims) {
      touchChunk(tx, v);
      st.unplace(v);
    }
    if (!st.freeFor(c, d, 0, ts)) return false;
    st.place(c.id, d, 0, room);
    for (const v of victims) {
      const c2 = st.candidates(v);
      if (c2.length) {
        c2.sort((a, b) => a.cost - b.cost);
        st.place(v, c2[0].d, c2[0].p, c2[0].room);
      }
    }
    return true;
  };

  while (now() < deadline) {
    iter += 1;
    const unplacedIds = st.chunks.filter((c) => c.d < 0).map((c) => c.id);
    // ช่วงคาบที่ค้างนานเกินไป ให้แยกเป็นช่วงสั้นลง
    if (unplacedIds.length && iter % 200 === 0 && prob.dataset.settings.allowSplit) {
      for (const id of unplacedIds) {
        const n = (stuck.get(id) || 0) + 1;
        stuck.set(id, n);
        if (n >= 3 && st.chunks[id].len > 1 && !st.chunks[id].fixed) {
          st.splitChunk(id);
          stuck.delete(id);
          cur = evaluate(st);
        }
      }
    }
    const tx = begin();
    const r = rand();
    let ok;
    if (unplacedIds.length && r < 0.5) ok = moveInsert(tx, unplacedIds);
    else if (cur.parts.missingDays > 0 && r < 0.65) ok = moveFixDaily(tx);
    else if (cur.parts.lateStart > 0 && r < 0.72) ok = moveFixStart(tx);
    else if (r < 0.75) ok = moveRelocate(tx);
    else if (r < 0.9) ok = moveSwap(tx);
    else ok = moveReteach(tx);

    if (!ok) {
      rollback(tx);
      continue;
    }
    const nx = evaluate(st);
    const delta = nx.total - cur.total;
    if (delta <= 0 || rand() < Math.exp(-delta / Math.max(0.01, temp))) {
      cur = nx;
      if (nx.total < best.total) {
        best = nx;
        bestSnap = st.snapshot();
        lastImprove = iter;
      }
    } else rollback(tx);

    if (iter % 50 === 0) temp = Math.max(0.5, temp * 0.97);
    if (iter % 400 === 0 && onTick) onTick({ iter, best });
    if (best.total === 0) break;
    if (iter - lastImprove > 20000 && best.hard === 0) break;
  }
  return { best, bestSnap, iter };
}

function restore(st, snap) {
  for (const c of st.chunks) if (c.d >= 0) st.unplace(c.id);
  // สร้างรายการช่วงคาบใหม่ให้ตรงกับ snapshot (หลัง snapshot อาจมีการแยกช่วงเพิ่ม)
  st.chunks = snap.chunks.map((sc) => ({ id: sc.id, unit: sc.unit, len: sc.len, d: -1, p: -1, room: -1, fixed: sc.fixed }));
  st.unitChunks = st.prob.units.map(() => []);
  for (const c of st.chunks) st.unitChunks[c.unit].push(c.id);
  snap.teachers.forEach((t, i) => st.setTeacher(i, t));
  for (const sc of snap.chunks) if (sc.d >= 0) st.place(sc.id, sc.d, sc.p, sc.room);
}

/**
 * จัดตาราง
 * options: { timeLimitMs, seed, onProgress }
 * คืนผลลัพธ์ที่พร้อมแสดงผล/ส่งออก
 */
export function solve(dataset, options = {}) {
  const t0 = now();
  const timeLimit = options.timeLimitMs ?? 10000;
  const seed = options.seed ?? Math.floor(Math.random() * 1e9);
  const rand = mulberry32(seed);
  const onProgress = options.onProgress || (() => {});
  const prob = prepareProblem(dataset);
  if (prob.errors.length) {
    return { ok: false, errors: prob.errors };
  }
  const useMRV = prob.chunks.length <= 400;
  let globalBest = null;
  let attempt = 0;
  let totalIter = 0;
  let noImprove = 0;
  const deadline = t0 + timeLimit;
  let lastReport = 0;
  const report = (phase, extra = {}) => {
    const t = now();
    if (t - lastReport < 120 && !extra.force) return;
    lastReport = t;
    const b = globalBest?.eval;
    onProgress({
      phase,
      attempt,
      iterations: totalIter + (extra.iter || 0),
      elapsedMs: t - t0,
      timeLimitMs: timeLimit,
      percent: Math.min(99, ((t - t0) / timeLimit) * 100),
      bestScore: b ? Math.round(b.total) : null,
      bestHard: b ? Math.round(b.hard) : null,
      unplaced: b ? b.parts.unplaced : null,
    });
  };

  // แบ่งเวลาเป็นหลายรอบ เพื่อหนีจุดที่ติดอยู่
  const attemptBudget = Math.max(800, timeLimit / 4);
  while (now() < deadline) {
    attempt += 1;
    const st = new State(prob, rand);
    st.targets = computeTargets(prob, rand);
    report('construct', { force: true });
    construct(st, prob, rand, useMRV);
    report('improve', { force: true });
    const end = Math.min(deadline, now() + attemptBudget);
    const res = improve(st, prob, rand, end, ({ iter, best }) => {
      if (!globalBest || best.total < globalBest.eval.total) {
        // แสดงความคืบหน้าระหว่างรอบ
        report('improve', { iter });
      } else report('improve', { iter });
    });
    totalIter += res.iter;
    if (!globalBest || res.best.total < globalBest.eval.total - 1e-9) {
      restore(st, res.bestSnap);
      globalBest = { eval: evaluate(st), state: st };
      noImprove = 0;
    } else noImprove += 1;
    report('improve', { force: true });
    if (globalBest.eval.total === 0) break;
    // ได้ตารางที่ผ่านเงื่อนไขบังคับแล้วและเริ่มใหม่ 2 รอบก็ไม่ดีขึ้น ถือว่าดีที่สุดแล้ว
    if (globalBest.eval.hard === 0 && noImprove >= 2) break;
    // พบตารางที่ไม่ผิดเงื่อนไขบังคับแล้ว และเหลือเวลาน้อย ไม่ต้องเริ่มรอบใหม่
    if (globalBest.eval.hard === 0 && deadline - now() < attemptBudget * 0.5) break;
  }
  onProgress({ phase: 'finalize', attempt, iterations: totalIter, elapsedMs: now() - t0, timeLimitMs: timeLimit, percent: 100, bestScore: Math.round(globalBest.eval.total), bestHard: Math.round(globalBest.eval.hard), unplaced: globalBest.eval.parts.unplaced });
  const result = buildResult(prob, globalBest.state, globalBest.eval, { seed, attempts: attempt, iterations: totalIter, elapsedMs: now() - t0 });
  return { ok: true, result };
}

/** แปลงสถานะเป็นผลลัพธ์ที่อ่านง่าย */
export function buildResult(prob, st, ev, meta) {
  const { tm, teachers, groups, rooms } = prob;
  const lessons = [];
  // รวมช่วงย่อยที่อยู่ติดกัน (วันเดียวกัน ห้องเดียวกัน ไม่ข้ามพักเที่ยง) ให้เป็นคาบเดียว
  const merged = [];
  const byUnit = new Map();
  for (const c of st.chunks) {
    if (!byUnit.has(c.unit)) byUnit.set(c.unit, []);
    byUnit.get(c.unit).push({ ...c });
  }
  for (const list of byUnit.values()) {
    const placedList = list.filter((c) => c.d >= 0).sort((a, b) => a.d - b.d || a.p - b.p);
    for (const c of placedList) {
      const prev = merged[merged.length - 1];
      if (prev && prev.unit === c.unit && prev.d === c.d && prev.p + prev.len === c.p && prev.room === c.room && tm.periods[c.p - 1].segment === tm.periods[c.p].segment) prev.len += c.len;
      else merged.push(c);
    }
    merged.push(...list.filter((c) => c.d < 0));
  }
  for (const c of merged) {
    const u = prob.units[c.unit];
    const ts = st.teachersOf(c.unit);
    const base = {
      subjectId: u.subject.id,
      subjectName: u.subject.name,
      category: u.subject.category,
      groupIds: u.groups.map((g) => groups[g].id),
      groupNames: u.groups.map((g) => groups[g].name),
      teacherIds: ts.map((t) => teachers[t].id),
      teacherNames: ts.map((t) => teachers[t].name),
      teacherPositions: ts.map((t) => teachers[t].position),
      combined: !!u.subject.combined,
      periods: c.len,
    };
    if (c.d < 0) {
      lessons.push({ ...base, placed: false });
      continue;
    }
    const room = c.room >= 0 ? rooms[c.room] : null;
    lessons.push({
      ...base,
      placed: true,
      dayIndex: c.d,
      day: tm.days[c.d],
      startPeriod: c.p,
      start: tm.periods[c.p].start,
      end: tm.periods[c.p + c.len - 1].end,
      roomId: room ? room.id : '',
      roomName: room ? room.name : u.subject.location || '-',
      roomType: room ? room.type : '',
      late: tm.periods[c.p + c.len - 1].late,
    });
  }
  lessons.sort((a, b) => (a.placed === b.placed ? 0 : a.placed ? -1 : 1) || (a.dayIndex ?? 99) - (b.dayIndex ?? 99) || (a.startPeriod ?? 0) - (b.startPeriod ?? 0) || a.groupNames.join().localeCompare(b.groupNames.join(), 'th'));
  lessons.forEach((l, i) => {
    l.id = `L${String(i + 1).padStart(3, '0')}`;
  });
  return {
    version: 1,
    createdAt: new Date().toISOString(),
    term: prob.dataset.settings.term,
    timeModel: { days: tm.days, periods: tm.periods.map((p) => ({ start: p.start, end: p.end, late: p.late, segment: p.segment })), lunch: tm.lunch, preferredEnd: tm.preferredEnd },
    lessons,
    score: { total: Math.round(ev.total * 10) / 10, hard: Math.round(ev.hard), soft: Math.round(ev.soft * 10) / 10, parts: ev.parts },
    meta,
  };
}
