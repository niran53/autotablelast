// หน้าภาพรวม
import { html, render } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { state, subscribe } from '../core/store.js';
import { openGuide } from '../ui/guide.js';

function view() {
  const ds = state.dataset;
  const v = state.validation;
  const hasData = ds.teachers.length && ds.groups.length && ds.subjects.length;
  const ready = hasData && v && !v.errors.length;
  const res = state.result;
  const totalHours = ds.subjects.reduce((a, s) => a + (s.periods || 0) * (s.groups?.length || ds.groups.length), 0);
  const placed = res ? res.lessons.filter((l) => l.placed).length : 0;
  return html`
    <div class="page-head">
      <div>
        <div class="eyebrow">ระบบจัดตารางสอนอัตโนมัติ</div>
        <h1>จัดตารางสอนได้ในไม่กี่วินาที</h1>
        <p>นำเข้าข้อมูลครู กลุ่มเรียน ห้องเรียน และรายวิชา ระบบจะจัดตารางที่ไม่ซ้อนกันและเป็นไปตามเงื่อนไขของแผนกให้อัตโนมัติ</p>
      </div>
      <div class="page-actions">
        <button class="btn btn-outline" type="button" data-guide>${icon('book')} อ่านคู่มือ</button>
        <a class="btn btn-primary btn-lg" href="${ready ? '#/schedule' : '#/import'}">${ready ? 'ไปจัดตาราง' : 'เริ่มนำเข้าข้อมูล'} ${icon('arrowRight')}</a>
      </div>
    </div>

    <div class="steps" style="margin-bottom:22px">
      <a class="step-card ${hasData ? 'done' : ''}" href="#/import">
        <span class="step-num">${hasData ? icon('check') : '1'}</span>
        <h3>นำเข้าข้อมูล</h3>
        <p>${hasData ? `ครู ${ds.teachers.length} คน กลุ่มเรียน ${ds.groups.length} กลุ่ม รายวิชา ${ds.subjects.length} วิชา` : 'CSV, Excel, JSON หรือ PDF หรือใช้ข้อมูลตัวอย่าง'}</p>
      </a>
      <a class="step-card ${res ? 'done' : ''}" href="#/schedule">
        <span class="step-num">${res ? icon('check') : '2'}</span>
        <h3>จัดตาราง</h3>
        <p>${res ? `จัดแล้ว ${placed} คาบ ใช้เวลา ${(res.meta.elapsedMs / 1000).toFixed(1)} วินาที` : 'กดเริ่ม แล้วดูสถานะและเวลาที่ใช้แบบเรียลไทม์'}</p>
      </a>
      <a class="step-card" href="#/result">
        <span class="step-num">3</span>
        <h3>ดูผลและส่งออก</h3>
        <p>ตารางรายกลุ่ม รายครู รายห้อง ส่งออก CSV, Excel, JSON, PDF</p>
      </a>
    </div>

    <div class="grid-4" style="margin-bottom:22px">
      ${[
        ['teacher', 'ครูผู้สอน', ds.teachers.length, 'คน'],
        ['users', 'กลุ่มเรียน', ds.groups.length, `กลุ่ม (${ds.groups.reduce((a, g) => a + (g.students || 0), 0)} คน)`],
        ['door', 'ห้องเรียน', ds.rooms.length, 'ห้อง'],
        ['layers', 'รายวิชา', ds.subjects.length, `วิชา (${totalHours} คาบ/สัปดาห์)`],
      ].map(([ic, label, n, unit]) => html`<div class="card stat"><span class="stat-ico">${icon(ic)}</span><div><div class="stat-value">${n}</div><div class="stat-label">${label} ${unit}</div></div></div>`)}
    </div>

    ${hasData
      ? v && v.errors.length
        ? html`<div class="alert alert-bad">${icon('alert')}<div class="alert-body"><div class="alert-title">ข้อมูลยังมีข้อผิดพลาด ${v.errors.length} รายการ</div>แก้ไขที่หน้า <a href="#/import">นำเข้าข้อมูล</a> ก่อนเริ่มจัดตาราง</div></div>`
        : html`<div class="alert alert-ok">${icon('check')}<div class="alert-body"><div class="alert-title">ข้อมูลพร้อมจัดตาราง</div>ภาคเรียน ${ds.settings.term || '-'} เรียน${ds.settings.days.join(' ')} เริ่ม ${ds.settings.dayStart} น. พักเที่ยง ${ds.settings.lunchStart}-${ds.settings.lunchEnd} น.</div></div>`
      : html`<div class="card empty-state"><span class="es-ico">${icon('upload')}</span><h2>ยังไม่มีข้อมูล</h2><p>เริ่มจากนำเข้าไฟล์ข้อมูลของแผนก หรือทดลองด้วยข้อมูลตัวอย่างของแผนกคอมพิวเตอร์ ภาคเรียน 1/2569</p><a class="btn btn-primary" href="#/import">${icon('upload')} ไปหน้านำเข้าข้อมูล</a></div>`}
  `;
}

export function mount(el) {
  const draw = () => render(el, view());
  draw();
  el.addEventListener('click', (e) => {
    if (e.target.closest('[data-guide]')) openGuide();
  });
  return subscribe(draw);
}
