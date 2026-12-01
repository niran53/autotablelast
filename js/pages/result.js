// หน้าผลลัพธ์: ตารางรายกลุ่ม รายครู รายห้อง รายการคาบ ภาระงาน ผลตรวจเงื่อนไข และการส่งออก
import { html, render, $, $$ } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { toast, openModal } from '../ui/feedback.js';
import { state, subscribe } from '../core/store.js';
import { normalizeDataset } from '../core/model.js';
import { verifyResult } from '../scheduler/verify.js';
import { timetableHTML, legendHTML, bindLessonDetails } from '../ui/timetable-view.js';
import { exportCSV, exportJSON, exportXLSX, exportPDF } from '../io/exporters.js';

let tab = 'groups';
const selection = { groups: 'all', teachers: 'all', rooms: 'all' };
let lessonFilter = '';
let ctx = null; // { dataset, result, verification }

function compute() {
  if (!state.result) return null;
  const { dataset } = normalizeDataset(state.dataset);
  const verification = verifyResult(dataset, state.result);
  return { dataset, result: state.result, verification };
}

function selector(kind, items, label) {
  return html`<div class="chips" role="group" aria-label="เลือก${label}">
    <button class="chip" type="button" data-sel="${kind}" data-id="all" aria-pressed="${selection[kind] === 'all'}">ทั้งหมด</button>
    ${items.map((i) => html`<button class="chip" type="button" data-sel="${kind}" data-id="${i.id}" aria-pressed="${selection[kind] === i.id}">${i.name}</button>`)}
  </div>`;
}

function groupsTab() {
  const { dataset, result, verification } = ctx;
  const list = selection.groups === 'all' ? dataset.groups : dataset.groups.filter((g) => g.id === selection.groups);
  return html`${selector('groups', dataset.groups, 'กลุ่มเรียน')}
    <div style="margin-top:16px">${list.map((g) => {
      const s = verification.groupSummary.find((x) => x.id === g.id);
      return timetableHTML(result, 'group', g.id, { title: `ตารางเรียน กลุ่ม ${g.name}`, subtitle: `ครูที่ปรึกษา ${s?.advisor || '-'} | นักเรียน ${g.students || '-'} คน | เรียน ${s?.hours || 0} คาบ/สัปดาห์` });
    })}</div>${legendHTML()}`;
}

function teachersTab() {
  const { dataset, result, verification } = ctx;
  const list = selection.teachers === 'all' ? dataset.teachers : dataset.teachers.filter((t) => t.id === selection.teachers);
  return html`${selector('teachers', dataset.teachers, 'ครู')}
    <div style="margin-top:16px">${list.map((t) => {
      const s = verification.teacherSummary.find((x) => x.id === t.id);
      return timetableHTML(result, 'teacher', t.id, { title: `ตารางสอน ${t.name}`, subtitle: `ตำแหน่ง ${t.position || '-'} | แผนก ${t.department || '-'} | สอน ${s?.hours || 0} ชม./สัปดาห์ (กำหนด ${t.minHours}-${t.maxHours})` });
    })}</div>${legendHTML()}`;
}

function roomsTab() {
  const { dataset, result, verification } = ctx;
  if (!dataset.rooms.length) return html`<p class="muted">ไม่มีข้อมูลห้องเรียน</p>`;
  const list = selection.rooms === 'all' ? dataset.rooms : dataset.rooms.filter((r) => r.id === selection.rooms);
  return html`${selector('rooms', dataset.rooms, 'ห้อง')}
    <div style="margin-top:16px">${list.map((r) => {
      const s = verification.roomSummary.find((x) => x.id === r.id);
      return timetableHTML(result, 'room', r.id, { title: `ตารางการใช้ ${r.name}`, subtitle: `ประเภท ${r.type || '-'} | ใช้งาน ${s?.hours || 0} คาบ (${s?.usage || 0}% ของเวลาทั้งหมด)` });
    })}</div>${legendHTML()}`;
}

function lessonsTab() {
  const { result } = ctx;
  const q = lessonFilter.trim().toLowerCase();
  const rows = result.lessons.filter((l) => !q || [l.day, l.subjectName, l.subjectId, l.groupNames.join(' '), l.teacherNames.join(' '), l.roomName, l.teacherPositions.join(' ')].join(' ').toLowerCase().includes(q));
  return html`<div class="stack">
    <div class="search"><label class="sr-only" for="lessonSearch">ค้นหารายการคาบ</label>${icon('search')}<input class="input" id="lessonSearch" type="search" placeholder="ค้นหาวัน วิชา กลุ่ม ครู หรือห้อง" value="${lessonFilter}" /></div>
    <p class="muted" style="margin:0">แสดง ${rows.length} จาก ${result.lessons.length} รายการ</p>
    <div class="table-wrap table-scroll"><table class="table">
      <thead><tr><th>วัน</th><th>เวลา</th><th class="num">คาบ</th><th>กลุ่มเรียน</th><th>รหัสวิชา</th><th>ชื่อวิชา</th><th>ครูผู้สอน</th><th>ตำแหน่ง</th><th>ห้อง/สถานที่</th><th>หมายเหตุ</th></tr></thead>
      <tbody>${rows.map(
        (l) => html`<tr>
          <td class="nowrap">${l.day || '-'}</td><td class="nowrap">${l.placed ? `${l.start}-${l.end}` : '-'}</td><td class="num">${l.periods}</td>
          <td class="wrap">${l.groupNames.join(', ')}</td><td>${l.subjectId}</td><td class="wrap">${l.subjectName}</td><td class="wrap">${l.teacherNames.join(', ')}</td><td>${l.teacherPositions.join(', ')}</td><td>${l.roomName || '-'}</td>
          <td>${!l.placed ? html`<span class="badge badge-bad">ยังจัดไม่ได้</span>` : ''}${l.combined ? html`<span class="badge badge-info">เรียนรวม</span>` : ''}${l.late ? html`<span class="badge badge-warn">เลิกช้า</span>` : ''}</td>
        </tr>`,
      )}</tbody>
    </table></div>
  </div>`;
}

function loadTab() {
  const { result, verification } = ctx;
  const days = result.timeModel.days;
  return html`<div class="stack">
    <div class="table-wrap"><table class="table">
      <caption class="sr-only">ภาระงานสอนของครู</caption>
      <thead><tr><th>ครูผู้สอน</th><th>ตำแหน่ง</th><th>แผนก</th><th class="num">ชั่วโมงรวม</th><th class="num">กำหนด</th>${days.map((d) => html`<th class="num">${d}</th>`)}<th>วิชาที่สอน</th><th>สถานะ</th></tr></thead>
      <tbody>${verification.teacherSummary.map(
        (t) => html`<tr><td>${t.name}</td><td>${t.position || '-'}</td><td>${t.department || '-'}</td><td class="num"><strong>${t.hours}</strong></td><td class="num">${t.minHours}-${t.maxHours}</td>${t.perDay.map((h) => html`<td class="num">${h || '-'}</td>`)}<td class="wrap">${t.subjects.join(', ') || '-'}</td><td><span class="badge ${t.status === 'ผ่าน' ? 'badge-ok' : 'badge-bad'}">${t.status}</span></td></tr>`,
      )}</tbody>
    </table></div>
    <div class="grid-2">
      <div class="table-wrap"><table class="table"><caption class="sr-only">สรุปกลุ่มเรียน</caption>
        <thead><tr><th>กลุ่มเรียน</th><th class="num">นักเรียน</th><th>ครูที่ปรึกษา</th><th class="num">คาบ/สัปดาห์</th><th>เลิกเรียนล่าสุด</th></tr></thead>
        <tbody>${verification.groupSummary.map((g) => html`<tr><td>${g.name}</td><td class="num">${g.students || '-'}</td><td>${g.advisor}</td><td class="num">${g.hours}</td><td>${g.lastEnd.map((e, i) => `${days[i].slice(0, 2)} ${e}`).join(', ')}</td></tr>`)}</tbody>
      </table></div>
      <div class="table-wrap"><table class="table"><caption class="sr-only">การใช้ห้อง</caption>
        <thead><tr><th>ห้อง</th><th>ประเภท</th><th class="num">ใช้งาน (คาบ)</th><th class="num">อัตราการใช้</th></tr></thead>
        <tbody>${verification.roomSummary.length ? verification.roomSummary.map((r) => html`<tr><td>${r.name}</td><td>${r.type}</td><td class="num">${r.hours}</td><td class="num">${r.usage}%</td></tr>`) : html`<tr><td colspan="4" class="table-empty">ไม่มีข้อมูลห้อง</td></tr>`}</tbody>
      </table></div>
    </div>
  </div>`;
}

function checksTab() {
  const { verification } = ctx;
  const group = (type, title) => html`<h3 style="margin-top:8px">${title}</h3><ul class="checks">${verification.checks
    .filter((c) => c.type === type)
    .map(
      (c) => html`<li class="check-item ${c.ok ? 'ok' : 'bad'} ${type}">
        <span class="ci-ico" aria-hidden="true">${icon(c.ok ? 'check' : type === 'hard' ? 'x' : 'alert')}</span>
        <div><div class="ci-title">${c.label} <span class="badge ${c.ok ? 'badge-ok' : type === 'hard' ? 'badge-bad' : 'badge-warn'}">${c.ok ? 'ผ่าน' : 'ไม่ผ่าน'}</span></div>
        <ul class="ci-detail">${c.detail.map((d) => html`<li>${d}</li>`)}</ul></div>
      </li>`,
    )}</ul>`;
  return html`${group('hard', 'เงื่อนไขที่ต้องเป็นไปตาม')}${group('soft', 'เงื่อนไขที่ควรทำ (ถ้าเป็นไปได้)')}`;
}

function view() {
  if (!ctx) {
    return html`<div class="page-head"><div><div class="eyebrow">ขั้นที่ 3</div><h1>ผลลัพธ์และส่งออก</h1></div></div>
      <div class="card empty-state"><span class="es-ico">${icon('table')}</span><h2>ยังไม่มีตารางผลลัพธ์</h2><p>ไปที่หน้าจัดตารางแล้วกดปุ่ม "เริ่ม" หรือนำเข้าไฟล์ JSON ที่ส่งออกจากระบบนี้</p><a class="btn btn-primary" href="#/schedule">${icon('cpu')} ไปหน้าจัดตาราง</a></div>`;
  }
  const { dataset, result, verification } = ctx;
  const hard = verification.checks.filter((c) => c.type === 'hard');
  const soft = verification.checks.filter((c) => c.type === 'soft');
  const ok = verification.hardFailed === 0;
  const placedHours = result.lessons.filter((l) => l.placed).reduce((a, l) => a + l.periods * l.groupIds.length, 0);
  const tabs = [
    ['groups', 'ตารางกลุ่มเรียน', dataset.groups.length],
    ['teachers', 'ตารางสอนครู', dataset.teachers.length],
    ['rooms', 'ตารางห้อง', dataset.rooms.length],
    ['lessons', 'รายการคาบทั้งหมด', result.lessons.length],
    ['load', 'ภาระงานสอน'],
    ['checks', 'ตรวจเงื่อนไข', verification.hardFailed + verification.softFailed || undefined],
  ];
  const body = { groups: groupsTab, teachers: teachersTab, rooms: roomsTab, lessons: lessonsTab, load: loadTab, checks: checksTab }[tab]();
  return html`
    <div class="page-head">
      <div>
        <div class="eyebrow">ขั้นที่ 3</div>
        <h1>ผลลัพธ์และส่งออก</h1>
        <p>ภาคเรียน ${result.term || '-'} | สร้างเมื่อ ${new Date(result.createdAt).toLocaleString('th-TH')} | กดที่ช่องวิชาเพื่อดูรายละเอียด | ส่งออกเลือกเฉพาะตารางที่ต้องการได้</p>
      </div>
      <div class="page-actions">
        <button class="btn" type="button" data-exp="csv">${icon('download')} CSV</button>
        <button class="btn" type="button" data-exp="xlsx">${icon('download')} Excel</button>
        <button class="btn" type="button" data-exp="json">${icon('download')} JSON</button>
        <button class="btn btn-primary" type="button" data-exp="pdf">${icon('download')} PDF</button>
        <button class="btn btn-ghost" type="button" data-exp="print">${icon('printer')} พิมพ์</button>
      </div>
    </div>

    <div class="grid-4" style="margin-bottom:18px">
      <div class="card stat ${ok ? 'ok' : 'bad'}"><span class="stat-ico">${icon(ok ? 'check' : 'alert')}</span><div><div class="stat-value">${hard.length - verification.hardFailed}/${hard.length}</div><div class="stat-label">เงื่อนไขบังคับที่ผ่าน</div></div></div>
      <div class="card stat ${verification.softFailed ? 'warn' : 'ok'}"><span class="stat-ico">${icon('sparkle')}</span><div><div class="stat-value">${soft.length - verification.softFailed}/${soft.length}</div><div class="stat-label">เงื่อนไขที่ควรทำที่ผ่าน</div></div></div>
      <div class="card stat"><span class="stat-ico">${icon('layers')}</span><div><div class="stat-value">${placedHours}</div><div class="stat-label">คาบเรียนที่จัดแล้ว (รวมทุกกลุ่ม)</div></div></div>
      <div class="card stat"><span class="stat-ico">${icon('clock')}</span><div><div class="stat-value">${(result.meta.elapsedMs / 1000).toFixed(1)} วิ</div><div class="stat-label">เวลาที่ใช้จัดตาราง</div></div></div>
    </div>

    ${ok ? '' : html`<div class="alert alert-bad" style="margin-bottom:18px">${icon('alert')}<div class="alert-body"><div class="alert-title">ตารางนี้ยังผิดเงื่อนไขบังคับ ${verification.hardFailed} ข้อ</div>ดูรายละเอียดที่แท็บ "ตรวจเงื่อนไข" แล้วลองจัดใหม่หรือปรับข้อมูล</div></div>`}

    <div class="card">
      <div class="tabs" role="tablist" aria-label="มุมมองผลลัพธ์">
        ${tabs.map(([k, label, n]) => html`<button class="tab" role="tab" type="button" id="rtab-${k}" aria-selected="${tab === k}" aria-controls="rpanel" data-rtab="${k}">${label}${n !== undefined ? html`<span class="count">${n}</span>` : ''}</button>`)}
      </div>
      <div id="rpanel" role="tabpanel" aria-labelledby="rtab-${tab}">${body}</div>
    </div>`;
}

const FORMATS = [
  ['xlsx', 'Excel (.xlsx)'],
  ['pdf', 'PDF'],
  ['csv', 'CSV'],
  ['json', 'JSON'],
];

/** ค่าที่เลือกไว้ล่วงหน้า: ถ้ากำลังดูตารางใดอยู่ ให้เลือกเฉพาะตารางนั้น */
function defaultSelection() {
  const { dataset } = ctx;
  const one = (kind) => selection[kind] !== 'all' && (tab === kind) ? [selection[kind]] : null;
  const single = one('groups') || one('teachers') || one('rooms');
  if (single) {
    return { summary: false, groups: one('groups') || [], teachers: one('teachers') || [], rooms: one('rooms') || [] };
  }
  return { summary: true, groups: dataset.groups.map((g) => g.id), teachers: dataset.teachers.map((t) => t.id), rooms: dataset.rooms.map((r) => r.id) };
}

function pickList(kind, label, items, selected) {
  if (!items.length) return '';
  return html`<fieldset class="export-group">
    <legend>${label} <span class="muted">(<span data-count="${kind}">${selected.length}</span>/${items.length})</span></legend>
    <div class="row" style="gap:6px;margin-bottom:8px">
      <button class="btn btn-sm" type="button" data-all="${kind}">เลือกทั้งหมด</button>
      <button class="btn btn-sm btn-ghost" type="button" data-none="${kind}">ไม่เลือก</button>
    </div>
    <div class="export-items">${items.map((i) => html`<label class="check"><input type="checkbox" name="${kind}" value="${i.id}" ${selected.includes(i.id) ? 'checked' : ''} /> ${i.name}</label>`)}</div>
  </fieldset>`;
}

function openExportDialog(format) {
  const { dataset, result, verification } = ctx;
  const sel = defaultSelection();
  openModal({
    title: 'ส่งออกตาราง',
    wide: true,
    body: html`<form id="expForm" class="stack">
      <fieldset style="border:0;padding:0;margin:0">
        <legend class="label" style="font-weight:600;margin-bottom:6px">รูปแบบไฟล์</legend>
        <div class="segmented">${FORMATS.map(([k, label]) => html`<label><input type="radio" name="format" value="${k}" ${k === format ? 'checked' : ''} /><span>${label}</span></label>`)}</div>
      </fieldset>
      <p class="muted" style="margin:0" id="expHint"></p>
      <label class="check" id="summaryRow"><input type="checkbox" name="summary" ${sel.summary ? 'checked' : ''} /> สรุปผล ภาระงานสอน และรายงานตรวจเงื่อนไข</label>
      ${pickList('groups', 'ตารางเรียนกลุ่ม', dataset.groups, sel.groups)}
      ${pickList('teachers', 'ตารางสอนครู', dataset.teachers, sel.teachers)}
      ${pickList('rooms', 'ตารางการใช้ห้อง', dataset.rooms, sel.rooms)}
      <div id="expProgress" aria-live="polite"></div>
    </form>`,
    footer: html`<button class="btn" type="button" data-close>ยกเลิก</button><button class="btn btn-primary" type="submit" form="expForm">${icon('download')} ดาวน์โหลด</button>`,
    onOpen(modal, close) {
      const form = $('#expForm', modal);
      const hints = {
        xlsx: 'Excel: แต่ละตารางที่เลือกแยกเป็นชีต พร้อมรายการคาบของตารางที่เลือก',
        pdf: 'PDF: กระดาษ A4 แนวนอน หน้าละหนึ่งตาราง',
        csv: 'CSV: รายการคาบเรียนเฉพาะของกลุ่ม ครู หรือห้องที่เลือก (หนึ่งแถวต่อหนึ่งคาบ)',
        json: 'JSON: ข้อมูลนำเข้าทั้งหมด และคาบเรียนเฉพาะของตารางที่เลือก',
      };
      const refresh = () => {
        const f = form.format.value;
        $('#expHint', modal).textContent = hints[f];
        $('#summaryRow', modal).style.display = f === 'xlsx' || f === 'pdf' ? '' : 'none';
        for (const k of ['groups', 'teachers', 'rooms']) {
          const c = $(`[data-count="${k}"]`, modal);
          if (c) c.textContent = $$(`input[name="${k}"]:checked`, modal).length;
        }
      };
      refresh();
      form.addEventListener('change', refresh);
      form.addEventListener('click', (e) => {
        const all = e.target.closest('[data-all]');
        const none = e.target.closest('[data-none]');
        if (all) $$(`input[name="${all.dataset.all}"]`, modal).forEach((x) => (x.checked = true));
        if (none) $$(`input[name="${none.dataset.none}"]`, modal).forEach((x) => (x.checked = false));
        if (all || none) refresh();
      });
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const f = form.format.value;
        const pick = (k) => $$(`input[name="${k}"]:checked`, modal).map((x) => x.value);
        const chosen = { summary: (f === 'xlsx' || f === 'pdf') && form.summary.checked, groups: pick('groups'), teachers: pick('teachers'), rooms: pick('rooms') };
        chosen.partial = chosen.groups.length < dataset.groups.length || chosen.teachers.length < dataset.teachers.length || chosen.rooms.length < dataset.rooms.length;
        const any = chosen.groups.length + chosen.teachers.length + chosen.rooms.length;
        if (!any && !chosen.summary) return toast('กรุณาเลือกอย่างน้อย 1 ตาราง', 'bad');
        if (!any && (f === 'csv' || f === 'json')) return toast('กรุณาเลือกกลุ่ม ครู หรือห้องอย่างน้อย 1 รายการ', 'bad');
        const out = $('#expProgress', modal);
        $$('button', modal).forEach((b) => (b.disabled = true));
        try {
          if (f === 'csv') exportCSV(result, chosen);
          if (f === 'json') exportJSON(dataset, result, verification, chosen);
          if (f === 'xlsx') exportXLSX(dataset, result, verification, chosen);
          if (f === 'pdf') {
            const n = await exportPDF(dataset, result, verification, chosen, (d, t) => {
              out.innerHTML = String(html`<div class="row" style="margin-bottom:6px"><span class="spinner"></span> กำลังสร้างหน้า ${d}/${t}</div><div class="progress"><div class="progress-bar" style="width:${Math.round((d / t) * 100)}%"></div></div>`);
            });
            toast(`สร้าง PDF ${n} หน้าแล้ว`, 'ok');
          } else toast('ดาวน์โหลดไฟล์แล้ว', 'ok');
          close();
        } catch (err) {
          toast(`ส่งออกไม่สำเร็จ: ${err.message}`, 'bad', 6000);
          $$('button', modal).forEach((b) => (b.disabled = false));
        }
      });
    },
  });
}

export function mount(el) {
  ctx = compute();
  const draw = () => render(el, view());
  draw();
  bindLessonDetails(el, () => ctx);
  const unsub = subscribe((change) => {
    if (change === 'result' || change === 'dataset') {
      ctx = compute();
      draw();
    }
  });
  el.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-rtab]');
    if (t) {
      tab = t.dataset.rtab;
      draw();
      $(`#rtab-${tab}`, el)?.focus();
      return;
    }
    const s = e.target.closest('[data-sel]');
    if (s) {
      selection[s.dataset.sel] = s.dataset.id;
      draw();
      return;
    }
    const x = e.target.closest('[data-exp]');
    if (!x || !ctx) return;
    if (x.dataset.exp === 'print') return window.print();
    openExportDialog(x.dataset.exp);
  });
  el.addEventListener('input', (e) => {
    if (e.target.id === 'lessonSearch') {
      lessonFilter = e.target.value;
      const pos = e.target.selectionStart;
      draw();
      const i = $('#lessonSearch', el);
      i.focus();
      i.setSelectionRange(pos, pos);
    }
  });
  return unsub;
}
