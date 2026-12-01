// ตารางแสดงและแก้ไขข้อมูลนำเข้า (ตั้งค่า ครู กลุ่มเรียน ห้อง รายวิชา)
import { html, esc, $, $$ } from './dom.js';
import { icon } from './icons.js';
import { openModal, confirmDialog, toast } from './feedback.js';
import { TABLES, SETTINGS_FIELDS, parseBool } from '../core/schema.js';
import { DEFAULT_DAYS, formatTimeRanges, parseTimeRanges, toMin } from '../core/time.js';
import { state, updateTable, updateSettings } from '../core/store.js';

const ALL_DAYS = [...DEFAULT_DAYS, 'เสาร์', 'อาทิตย์'];
let activeTab = 'teachers';
let filterText = '';

function nameOf(list, id) {
  const x = list.find((i) => i.id === id);
  return x ? x.name : id;
}

function display(tableKey, field, row) {
  const v = row[field.key];
  const ds = state.dataset;
  if (field.type === 'times') return Array.isArray(v) ? formatTimeRanges(v) : v || '';
  if (field.type === 'bool') return v === true || parseBool(v) ? 'ใช่' : '-';
  if (field.type === 'list') {
    const arr = Array.isArray(v) ? v : String(v || '').split(/[;,]/).filter(Boolean);
    if (tableKey === 'teachers' && field.key === 'subjects') return arr.map((id) => nameOf(ds.subjects, id)).join(', ');
    if (tableKey === 'subjects' && field.key === 'teachers') return arr.map((id) => nameOf(ds.teachers, id)).join(', ');
    if (tableKey === 'subjects' && field.key === 'groups') return arr.length ? arr.map((id) => nameOf(ds.groups, id)).join(', ') : 'ทุกกลุ่ม';
    return arr.join(', ');
  }
  if (tableKey === 'groups' && field.key === 'advisor') return v ? nameOf(ds.teachers, v) : '';
  if (tableKey === 'subjects' && field.key === 'roomType') return v || 'ไม่จองห้อง';
  return v ?? '';
}

// คอลัมน์ที่แสดงในตาราง (ซ่อนบางคอลัมน์เพื่อให้อ่านง่าย ดูเพิ่มเติมได้ในหน้าต่างแก้ไข)
const VISIBLE = {
  teachers: ['id', 'name', 'department', 'position', 'minHours', 'maxHours', 'subjects', 'unavailable', 'avoid', 'teachDaily'],
  groups: ['id', 'name', 'level', 'students', 'advisor'],
  rooms: ['id', 'name', 'type', 'capacity'],
  subjects: ['id', 'name', 'category', 'periods', 'roomType', 'location', 'teacherDepartment', 'teachers', 'combined', 'advisorOnly', 'fixedTime', 'groups'],
};

export function dataEditorHTML() {
  const ds = state.dataset;
  const tabs = [{ key: 'settings', label: 'ตั้งค่าเวลาเรียน' }, ...TABLES.map((t) => ({ key: t.key, label: t.label, count: (ds[t.key] || []).length }))];
  return html`<div class="card" id="dataEditor">
    <div class="card-head">
      <div><h2>ข้อมูลที่ใช้จัดตาราง</h2><p>ตรวจสอบ เพิ่ม แก้ไข หรือลบข้อมูลได้ทันที ระบบบันทึกอัตโนมัติในเบราว์เซอร์</p></div>
    </div>
    <div class="tabs" role="tablist" aria-label="ประเภทข้อมูล">
      ${tabs.map((t) => html`<button class="tab" role="tab" type="button" id="tab-${t.key}" aria-selected="${t.key === activeTab}" aria-controls="panel-data" data-tab="${t.key}">${t.label}${t.count !== undefined ? html`<span class="count">${t.count}</span>` : ''}</button>`)}
    </div>
    <div id="panel-data" role="tabpanel" aria-labelledby="tab-${activeTab}">${activeTab === 'settings' ? settingsHTML() : tableHTML(activeTab)}</div>
  </div>`;
}

function settingsHTML() {
  const s = state.dataset.settings;
  const days = Array.isArray(s.days) ? s.days : DEFAULT_DAYS;
  return html`<form id="settingsForm" class="stack">
    <div class="form-grid">
      <div class="field"><label for="st-term">ภาคเรียน</label><input class="input" id="st-term" name="term" value="${s.term || ''}" placeholder="เช่น 1/2569" /></div>
      <div class="field"><label for="st-period">นาทีต่อคาบ</label><input class="input" id="st-period" name="periodMinutes" type="number" min="20" max="180" value="${s.periodMinutes}" /></div>
      <div class="field"><label for="st-start">เวลาเริ่มคาบแรก</label><input class="input" id="st-start" name="dayStart" type="time" value="${s.dayStart}" /></div>
      <div class="field"><label for="st-pref">ไม่ควรเรียนเกิน</label><input class="input" id="st-pref" name="preferredEnd" type="time" value="${s.preferredEnd}" /><span class="hint">ระบบจะพยายามไม่จัดคาบหลังเวลานี้</span></div>
      <div class="field"><label for="st-ls">พักเที่ยงเริ่ม</label><input class="input" id="st-ls" name="lunchStart" type="time" value="${s.lunchStart}" /></div>
      <div class="field"><label for="st-le">พักเที่ยงสิ้นสุด</label><input class="input" id="st-le" name="lunchEnd" type="time" value="${s.lunchEnd}" /></div>
      <div class="field"><label for="st-latest">เลิกเรียนช้าสุดที่ยอมได้</label><input class="input" id="st-latest" name="latestEnd" type="time" value="${s.latestEnd}" /><span class="hint">ใช้เมื่อจำเป็นจริง ๆ เท่านั้น</span></div>
      <div class="field"><span class="label">การฉีกคาบ</span><label class="check"><input type="checkbox" name="allowSplit" ${s.allowSplit !== false ? 'checked' : ''} /> ยอมแบ่งคาบของวิชาออกเป็นช่วงถ้าจัดต่อเนื่องไม่ได้</label></div>
      <div class="field"><span class="label">เวลาเริ่มเรียน</span><label class="check"><input type="checkbox" name="startEveryDay" ${s.startEveryDay !== false ? 'checked' : ''} /> ทุกกลุ่มต้องเริ่มเรียนคาบแรกทุกวัน (ไม่มีคาบว่างตอนเช้า)</label></div>
      <fieldset class="field full" style="border:0;padding:0;margin:0"><legend class="label">วันเรียน</legend>
        <div class="row">${ALL_DAYS.map((d) => html`<label class="check"><input type="checkbox" name="days" value="${d}" ${days.includes(d) ? 'checked' : ''} /> ${d}</label>`)}</div>
      </fieldset>
    </div>
    <div class="row"><button class="btn btn-primary" type="submit">${icon('save')} บันทึกการตั้งค่า</button></div>
  </form>`;
}

function tableHTML(key) {
  const t = TABLES.find((x) => x.key === key);
  const rows = state.dataset[key] || [];
  const fields = t.fields.filter((f) => VISIBLE[key].includes(f.key));
  const q = filterText.trim().toLowerCase();
  const shown = rows.map((r, i) => ({ r, i })).filter(({ r }) => !q || fields.some((f) => String(display(key, f, r)).toLowerCase().includes(q)));
  return html`<div class="stack">
    <div class="row">
      <div class="search" style="flex:1;min-width:200px"><label class="sr-only" for="dataSearch">ค้นหาในตาราง${t.label}</label>${icon('search')}<input class="input" id="dataSearch" type="search" placeholder="ค้นหา${t.label}" value="${filterText}" /></div>
      <button class="btn btn-primary" type="button" data-add="${key}">${icon('plus')} เพิ่ม${t.label}</button>
    </div>
    <div class="table-wrap table-scroll">
      <table class="table">
        <thead><tr><th scope="col" class="num">#</th>${fields.map((f) => html`<th scope="col">${f.label}</th>`)}<th scope="col" class="actions"><span class="sr-only">จัดการ</span></th></tr></thead>
        <tbody>${shown.length
          ? shown.map(({ r, i }) => html`<tr>
              <td class="num">${i + 1}</td>
              ${fields.map((f) => html`<td class="${['list', 'times'].includes(f.type) || f.key === 'name' || f.key === 'location' ? 'wrap' : ''}">${display(key, f, r)}</td>`)}
              <td class="actions">
                <button class="btn btn-ghost btn-sm" type="button" data-edit="${i}" aria-label="แก้ไข ${r.name || r.id}">${icon('edit')}</button>
                <button class="btn btn-ghost btn-sm" type="button" data-del="${i}" aria-label="ลบ ${r.name || r.id}">${icon('trash')}</button>
              </td></tr>`)
          : html`<tr><td class="table-empty" colspan="${fields.length + 2}">${rows.length ? 'ไม่พบข้อมูลที่ค้นหา' : `ยังไม่มีข้อมูล${t.label} นำเข้าไฟล์หรือกดปุ่มเพิ่ม`}</td></tr>`}
        </tbody>
      </table>
    </div>
  </div>`;
}

function checkList(name, options, selected) {
  if (!options.length) return html`<p class="muted">ยังไม่มีข้อมูลให้เลือก</p>`;
  return html`<div class="row" style="gap:6px 16px">${options.map((o) => html`<label class="check"><input type="checkbox" name="${name}" value="${o.id}" ${selected.includes(o.id) ? 'checked' : ''} /> ${o.name}</label>`)}</div>`;
}

function fieldInput(tableKey, f, row) {
  const ds = state.dataset;
  const v = row[f.key];
  const id = `f-${f.key}`;
  const req = f.required ? 'required' : '';
  const label = html`<label for="${id}">${f.label}${f.required ? ' *' : ''}</label>`;
  const hint = f.hint ? html`<span class="hint">${f.hint}</span>` : '';
  if (f.type === 'bool') return html`<div class="field"><span class="label">${f.label}</span><label class="check"><input type="checkbox" id="${id}" name="${f.key}" ${v === true || parseBool(v) ? 'checked' : ''} /> ใช่</label>${hint}</div>`;
  if (f.type === 'int') return html`<div class="field">${label}<input class="input" type="number" min="0" id="${id}" name="${f.key}" value="${v ?? ''}" ${req} />${hint}</div>`;
  if (f.type === 'times') return html`<div class="field full">${label}<input class="input" id="${id}" name="${f.key}" value="${Array.isArray(v) ? formatTimeRanges(v) : v || ''}" placeholder="เช่น จันทร์ 08:00-12:00; ศุกร์ 13:00-17:00" />${hint}</div>`;
  if (f.type === 'list') {
    const sel = Array.isArray(v) ? v : [];
    let opts = [];
    if (tableKey === 'teachers' && f.key === 'subjects') opts = ds.subjects;
    if (tableKey === 'subjects' && f.key === 'teachers') opts = ds.teachers;
    if (tableKey === 'subjects' && f.key === 'groups') opts = ds.groups;
    return html`<fieldset class="field full" style="border:0;padding:0;margin:0"><legend class="label">${f.label}</legend>${checkList(f.key, opts, sel)}${hint}</fieldset>`;
  }
  if (tableKey === 'groups' && f.key === 'advisor') {
    return html`<div class="field">${label}<select class="select" id="${id}" name="advisor"><option value="">- ไม่ระบุ -</option>${ds.teachers.map((t) => html`<option value="${t.id}" ${t.id === v ? 'selected' : ''}>${t.name} (${t.position || '-'})</option>`)}</select></div>`;
  }
  if (tableKey === 'subjects' && f.key === 'roomType') {
    const types = [...new Set(ds.rooms.map((r) => r.type).filter(Boolean))];
    return html`<div class="field">${label}<select class="select" id="${id}" name="roomType"><option value="">ไม่จองห้อง (ใช้สถานที่)</option>${types.map((t) => html`<option value="${t}" ${t === v ? 'selected' : ''}>ห้อง${t}</option>`)}</select>${hint}</div>`;
  }
  const lists = {
    department: [...new Set(ds.teachers.map((t) => t.department).filter(Boolean))],
    position: [...new Set(['หัวหน้าแผนก', 'ครูประจำ', ...ds.teachers.map((t) => t.position).filter(Boolean)])],
    teacherDepartment: [...new Set(ds.teachers.map((t) => t.department).filter(Boolean))],
    category: [...new Set(['วิชาชีพเฉพาะ', 'วิชาสามัญ', 'กิจกรรม', ...ds.subjects.map((s) => s.category).filter(Boolean)])],
    type: [...new Set(['คอมพิวเตอร์', 'ทฤษฎี', ...ds.rooms.map((r) => r.type).filter(Boolean)])],
    level: [...new Set(ds.groups.map((g) => g.level).filter(Boolean))],
  }[f.key];
  return html`<div class="field">${label}<input class="input" id="${id}" name="${f.key}" value="${v ?? ''}" ${req} ${lists ? html`list="dl-${f.key}"` : ''} />${lists ? html`<datalist id="dl-${f.key}">${lists.map((o) => html`<option value="${o}"></option>`)}</datalist>` : ''}${hint}</div>`;
}

function readForm(form, table, original) {
  const out = { ...original };
  const errors = [];
  for (const f of table.fields) {
    if (f.type === 'bool') out[f.key] = form.elements[f.key]?.checked || false;
    else if (f.type === 'list') out[f.key] = $$(`input[name="${f.key}"]:checked`, form).map((x) => x.value);
    else if (f.type === 'int') {
      const raw = form.elements[f.key]?.value ?? '';
      out[f.key] = raw === '' ? (f.key === 'maxHours' ? 40 : f.key === 'minHours' ? 0 : null) : Number(raw);
    } else if (f.type === 'times') {
      const raw = form.elements[f.key]?.value ?? '';
      const r = parseTimeRanges(raw);
      if (r.errors.length) errors.push(`${f.label}: ${r.errors.join(', ')}`);
      out[f.key] = r.items;
    } else out[f.key] = (form.elements[f.key]?.value ?? '').trim();
  }
  for (const f of table.fields) if (f.required && (out[f.key] === '' || out[f.key] === null || out[f.key] === undefined)) errors.push(`กรุณากรอก${f.label}`);
  return { row: out, errors };
}

function openRowEditor(key, index) {
  const t = TABLES.find((x) => x.key === key);
  const rows = state.dataset[key] || [];
  const isNew = index === null;
  const prefix = { teachers: 'T', groups: 'G', rooms: 'R', subjects: 'S' }[key];
  let n = rows.length + 1;
  while (rows.some((r) => r.id === `${prefix}${String(n).padStart(2, '0')}`)) n += 1;
  const original = isNew ? { id: `${prefix}${String(n).padStart(2, '0')}` } : rows[index];
  openModal({
    title: `${isNew ? 'เพิ่ม' : 'แก้ไข'}${t.label}`,
    wide: key === 'subjects' || key === 'teachers',
    body: html`<form id="rowForm" class="form-grid" novalidate>${t.fields.map((f) => fieldInput(key, f, original))}<div class="full" id="rowErrors" aria-live="polite"></div></form>`,
    footer: html`<button class="btn" type="button" data-close>ยกเลิก</button><button class="btn btn-primary" type="submit" form="rowForm">${icon('save')} บันทึก</button>`,
    onOpen(modal, close) {
      const form = $('#rowForm', modal);
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const { row, errors } = readForm(form, t, original);
        if (rows.some((r, i) => i !== index && String(r.id).toLowerCase() === String(row.id).toLowerCase())) errors.push(`รหัส ${row.id} ซ้ำกับรายการอื่น`);
        if (errors.length) {
          $('#rowErrors', modal).innerHTML = String(html`<div class="alert alert-bad">${icon('alert')}<div class="alert-body"><ul>${errors.map((x) => html`<li>${x}</li>`)}</ul></div></div>`);
          return;
        }
        const next = rows.slice();
        if (isNew) next.push(row);
        else next[index] = row;
        updateTable(key, next);
        close();
        toast(`บันทึก${t.label} "${row.name || row.id}" แล้ว`, 'ok');
      });
    },
  });
}

export function bindDataEditor(root, rerender) {
  root.addEventListener('click', async (e) => {
    const tab = e.target.closest('[data-tab]');
    if (tab) {
      activeTab = tab.dataset.tab;
      filterText = '';
      rerender();
      setTimeout(() => document.getElementById(`tab-${activeTab}`)?.focus(), 0);
      return;
    }
    const add = e.target.closest('[data-add]');
    if (add) return openRowEditor(add.dataset.add, null);
    const edit = e.target.closest('[data-edit]');
    if (edit) return openRowEditor(activeTab, Number(edit.dataset.edit));
    const del = e.target.closest('[data-del]');
    if (del) {
      const i = Number(del.dataset.del);
      const rows = state.dataset[activeTab];
      const t = TABLES.find((x) => x.key === activeTab);
      if (await confirmDialog(`ต้องการลบ${t.label} "${rows[i].name || rows[i].id}" ใช่หรือไม่`, { danger: true, okText: 'ลบ' })) {
        updateTable(activeTab, rows.filter((_, k) => k !== i));
        toast('ลบข้อมูลแล้ว', 'ok');
      }
    }
  });
  root.addEventListener('input', (e) => {
    if (e.target.id === 'dataSearch') {
      filterText = e.target.value;
      const pos = e.target.selectionStart;
      rerender();
      const el = document.getElementById('dataSearch');
      if (el) {
        el.focus();
        el.setSelectionRange(pos, pos);
      }
    }
  });
  root.addEventListener('submit', (e) => {
    if (e.target.id !== 'settingsForm') return;
    e.preventDefault();
    const f = e.target;
    const days = $$('input[name="days"]:checked', f).map((x) => x.value);
    if (!days.length) return toast('ต้องเลือกวันเรียนอย่างน้อย 1 วัน', 'bad');
    const vals = { term: f.term.value.trim(), periodMinutes: Number(f.periodMinutes.value) || 60, dayStart: f.dayStart.value, preferredEnd: f.preferredEnd.value, lunchStart: f.lunchStart.value, lunchEnd: f.lunchEnd.value, latestEnd: f.latestEnd.value, allowSplit: f.allowSplit.checked, startEveryDay: f.startEveryDay.checked, days };
    if (toMin(vals.lunchEnd) <= toMin(vals.lunchStart)) return toast('เวลาพักเที่ยงสิ้นสุดต้องหลังเวลาเริ่ม', 'bad');
    updateSettings(vals);
    toast('บันทึกการตั้งค่าแล้ว', 'ok');
  });
}

export { SETTINGS_FIELDS, esc };
