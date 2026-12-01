// แสดงตารางเรียน/ตารางสอนบนหน้าเว็บ (กริดสำหรับจอใหญ่ + รายวันสำหรับจอเล็ก)
import { html } from './dom.js';
import { buildGrid, categoryClass } from '../core/grid.js';
import { openModal } from './feedback.js';

function lessonMeta(l, view) {
  const teachers = l.teacherNames.map((n, i) => (l.teacherPositions[i] ? `${n} (${l.teacherPositions[i]})` : n)).join(', ');
  if (view === 'group') return [l.combined ? `ครูที่ปรึกษา: ${l.teacherNames.join(', ')}` : teachers, l.roomName];
  if (view === 'teacher') return [l.combined ? `เรียนรวม ${l.groupNames.join(', ')}` : l.groupNames.join(', '), l.roomName];
  return [l.groupNames.join(', '), l.teacherNames.join(', ')];
}

function lessonButton(l, view) {
  const [m1, m2] = lessonMeta(l, view);
  return html`<button type="button" class="lesson ${categoryClass(l.category)} ${l.late ? 'late' : ''}" data-lesson="${l.id}" aria-label="${l.subjectName} วัน${l.day} ${l.start} ถึง ${l.end} ${m1} ${m2}">
    <span class="ls-subject">${l.subjectName}</span>
    <span class="ls-meta">${m1}</span>
    <span class="ls-meta">${m2}</span>
    <span class="ls-time">${l.start}-${l.end} น. (${l.periods} คาบ)</span>
  </button>`;
}

export function timetableHTML(result, view, id, { title, subtitle } = {}) {
  const grid = buildGrid(result, view, id);
  const cols = grid.columns;
  const head = html`<thead><tr>
      <th class="col-day" scope="col">วัน / เวลา</th>
      ${cols.map((c) => (c.type === 'break' ? html`<th class="col-break" scope="col" aria-label="${c.label} ${c.start}-${c.end}"><small>${c.start}</small></th>` : html`<th scope="col" class="${c.late ? 'late' : ''}">คาบ ${c.number}<small>${c.start}-${c.end}</small></th>`))}
    </tr></thead>`;
  const body = html`<tbody>${grid.rows.map(
    (r, ri) => html`<tr>
      <th scope="row">${r.day}</th>
      ${r.cells.map((cell) => {
        if (cell.type === 'break') return ri === 0 ? html`<td class="break" rowspan="${grid.rows.length}"><span class="break-label">${cell.label}</span></td>` : '';
        if (cell.type === 'lesson') return html`<td class="lesson-cell" colspan="${cell.span}">${cell.lessons.map((l) => lessonButton(l, view))}</td>`;
        return html`<td class="empty"></td>`;
      })}
    </tr>`,
  )}</tbody>`;

  // มุมมองรายวันสำหรับจอเล็ก
  const days = html`<div class="tt-days">${grid.rows.map((r) => {
    const items = grid.lessons.filter((l) => l.dayIndex === r.dayIndex).sort((a, b) => a.startPeriod - b.startPeriod);
    const hours = items.reduce((a, l) => a + l.periods, 0);
    const lunch = result.timeModel.lunch;
    let lunchShown = false;
    return html`<section class="tt-day" aria-label="วัน${r.day}">
      <h4><span>${r.day}</span><span class="muted">${hours} คาบ</span></h4>
      <ul>${items.length
        ? items.map((l) => {
            const pre = lunch && !lunchShown && l.start >= lunch.end ? ((lunchShown = true), html`<li class="break-row">พักกลางวัน ${lunch.start}-${lunch.end} น.</li>`) : '';
            return html`${pre}<li>${lessonButton(l, view)}</li>`;
          })
        : html`<li class="free">ไม่มีคาบเรียน</li>`}</ul>
    </section>`;
  })}</div>`;

  return html`<section class="tt-block">
    ${title ? html`<div class="tt-title"><h3>${title}</h3>${subtitle ? html`<span class="muted">${subtitle}</span>` : ''}</div>` : ''}
    <div class="tt" role="region" aria-label="${title || 'ตาราง'}" tabindex="0"><table class="tt-table">${head}${body}</table></div>
    ${days}
  </section>`;
}

export function legendHTML() {
  return html`<div class="legend" aria-label="คำอธิบายสี">
    <span><i class="cat-vocational"></i>วิชาชีพเฉพาะ</span>
    <span><i class="cat-general"></i>วิชาสามัญ</span>
    <span><i class="cat-activity"></i>กิจกรรม (ลูกเสือ)</span>
    <span><i style="border:2px dashed var(--warning)"></i>เลิกหลังเวลาที่ควร</span>
  </div>`;
}

/** แสดงรายละเอียดคาบเมื่อกดที่ช่องในตาราง */
export function bindLessonDetails(root, getCtx) {
  root.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-lesson]');
    if (!btn) return;
    const c = getCtx();
    if (!c) return;
    const { result, dataset } = c;
    const l = result.lessons.find((x) => x.id === btn.dataset.lesson);
    if (!l) return;
    const sub = dataset.subjects.find((s) => s.id === l.subjectId);
    const room = dataset.rooms.find((r) => r.id === l.roomId);
    const teachers = l.teacherIds.map((tid) => dataset.teachers.find((t) => t.id === tid)).filter(Boolean);
    const groups = l.groupIds.map((gid) => dataset.groups.find((g) => g.id === gid)).filter(Boolean);
    openModal({
      title: l.subjectName,
      body: html`<dl class="kv">
        <dt>รหัสวิชา</dt><dd>${l.subjectId}</dd>
        <dt>หมวดวิชา</dt><dd>${l.category || '-'}</dd>
        <dt>วันและเวลา</dt><dd>วัน${l.day} ${l.start}-${l.end} น. (${l.periods} คาบ)</dd>
        <dt>คาบต่อสัปดาห์</dt><dd>${sub ? sub.periods : '-'} คาบ</dd>
        <dt>กลุ่มเรียน</dt><dd>${groups.map((g) => `${g.name} (${g.students || '-'} คน)`).join(', ') || l.groupNames.join(', ')}${l.combined ? ' (เรียนรวม)' : ''}</dd>
        <dt>ครูผู้สอน</dt><dd>${teachers.map((t) => `${t.name} ตำแหน่ง${t.position || '-'} แผนก${t.department || '-'}`).join(', ') || l.teacherNames.join(', ')}</dd>
        <dt>ห้อง/สถานที่</dt><dd>${l.roomName}${room ? ` (ประเภท${room.type})` : ''}</dd>
        ${l.late ? html`<dt>หมายเหตุ</dt><dd>เลิกหลังเวลาที่ไม่ควรเกิน</dd>` : ''}
      </dl>`,
      footer: html`<button class="btn btn-primary" type="button" data-close>ปิด</button>`,
    });
  });
}
