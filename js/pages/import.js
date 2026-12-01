// หน้านำเข้าข้อมูล
import { html, render, $, fmtBytes } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { toast, confirmDialog } from '../ui/feedback.js';
import { state, subscribe, setDataset, setResult, persist } from '../core/store.js';
import { normalizeDataset, analyzeDataset } from '../core/model.js';
import { buildTimeModel } from '../core/time.js';
import { emptyDataset } from '../core/schema.js';
import { SAMPLES } from '../core/samples.js';
import { ACCEPT, importFiles, tableLabel } from '../io/importers.js';
import { exportTemplateCSV, exportTemplateJSON, exportTemplatePdfText, exportTemplateXLSX } from '../io/exporters.js';
import { dataEditorHTML, bindDataEditor } from '../ui/data-editor.js';
import { openGuide } from '../ui/guide.js';

let mode = 'replace';
let busy = false;

function reportHTML() {
  const rep = state.lastImport;
  if (!rep) return '';
  return html`<div class="card">
    <div class="card-head"><div><h2>ผลการอ่านไฟล์ล่าสุด</h2><p>${new Date(rep.at).toLocaleString('th-TH')}</p></div></div>
    <ul class="file-report">${rep.reports.map(
      (r) => html`<li>
        ${r.ok ? html`<span class="badge badge-ok">${icon('check')} อ่านสำเร็จ</span>` : html`<span class="badge badge-bad">${icon('x')} อ่านไม่สำเร็จ</span>`}
        <span class="fname">${r.file}</span>
        <span class="muted">${r.format || ''} ${fmtBytes(r.size || 0)}</span>
        ${r.ok ? html`<span>${Object.entries(r.counts).map(([k, n]) => `${tableLabel(k)} ${n} ${k === 'settings' ? 'ค่า' : 'รายการ'}`).join(', ') || 'ไม่พบตารางข้อมูล'}</span>` : html`<span class="muted">${r.error}</span>`}
        ${r.notes.length ? html`<div class="muted" style="flex-basis:100%;font-size:.85rem">${r.notes.join(' / ')}</div>` : ''}
      </li>`,
    )}</ul>
  </div>`;
}

function validationHTML() {
  const v = state.validation;
  const ds = state.dataset;
  if (!ds.teachers.length && !ds.groups.length && !ds.subjects.length) return '';
  const an = v && !v.errors.length ? analyzeDataset(v.dataset, buildTimeModel(v.dataset.settings)) : null;
  const issues = an ? an.issues : [];
  const errs = [...(v?.errors || []), ...issues.filter((i) => i.level === 'error').map((i) => i.text)];
  const warns = [...(v?.warnings || []), ...issues.filter((i) => i.level === 'warn').map((i) => i.text)];
  return html`<div class="card">
    <div class="card-head"><div><h2>ผลการตรวจข้อมูล</h2><p>ระบบตรวจความครบถ้วนและความเป็นไปได้ก่อนจัดตาราง</p></div>
      ${errs.length ? html`<span class="badge badge-bad">ข้อผิดพลาด ${errs.length}</span>` : html`<span class="badge badge-ok">${icon('check')} พร้อมจัดตาราง</span>`}
    </div>
    <div class="stack">
      ${errs.length ? html`<div class="alert alert-bad" role="alert">${icon('alert')}<div class="alert-body"><div class="alert-title">ต้องแก้ไขก่อนจัดตาราง</div><ul>${errs.map((e) => html`<li>${e}</li>`)}</ul></div></div>` : ''}
      ${warns.length ? html`<div class="alert alert-warn">${icon('info')}<div class="alert-body"><div class="alert-title">ข้อควรตรวจสอบ</div><ul>${warns.map((e) => html`<li>${e}</li>`)}</ul></div></div>` : ''}
      ${an
        ? html`<div class="grid-2">
            <div class="table-wrap"><table class="table"><caption class="sr-only">ภาระงานครูโดยประมาณ</caption><thead><tr><th>ครู</th><th class="num">ชั่วโมงบังคับ</th><th class="num">สอนได้เพิ่ม</th><th class="num">กำหนด</th></tr></thead><tbody>${an.teacherStats.map((t) => html`<tr><td>${t.name}</td><td class="num">${t.forced}</td><td class="num">${t.possible}</td><td class="num">${t.min}-${t.max}</td></tr>`)}</tbody></table></div>
            <div class="stack">
              <div class="table-wrap"><table class="table"><caption class="sr-only">ชั่วโมงเรียนของแต่ละกลุ่ม</caption><thead><tr><th>กลุ่มเรียน</th><th class="num">คาบ/สัปดาห์</th><th class="num">เวลาที่มี</th></tr></thead><tbody>${an.groupHours.map((g) => html`<tr><td>${g.name}</td><td class="num">${g.hours}</td><td class="num">${an.slots}</td></tr>`)}</tbody></table></div>
              ${an.roomStats.length ? html`<div class="table-wrap"><table class="table"><caption class="sr-only">ความต้องการห้อง</caption><thead><tr><th>ประเภทห้อง</th><th class="num">จำนวนห้อง</th><th class="num">ต้องใช้ (คาบ)</th><th class="num">รองรับ (คาบ)</th></tr></thead><tbody>${an.roomStats.map((r) => html`<tr><td>${r.type}</td><td class="num">${r.rooms}</td><td class="num">${r.need}</td><td class="num">${r.capacity}</td></tr>`)}</tbody></table></div>` : ''}
            </div>
          </div>`
        : ''}
    </div>
  </div>`;
}

function view() {
  const ds = state.dataset;
  const ready = state.validation && !state.validation.errors.length && ds.teachers.length;
  return html`
    <div class="page-head">
      <div>
        <div class="eyebrow">ขั้นที่ 1</div>
        <h1>นำเข้าข้อมูล</h1>
        <p>รองรับไฟล์ CSV, Excel (.xlsx), JSON และ PDF เลือกได้หลายไฟล์พร้อมกัน ใช้ได้ทั้งข้อมูลขนาดเล็ก กลาง และใหญ่</p>
      </div>
      <div class="page-actions">
        <button class="btn btn-ghost" type="button" data-guide="g-format">${icon('book')} รูปแบบไฟล์</button>
        <button class="btn btn-danger" type="button" data-clear>${icon('trash')} ล้างข้อมูล</button>
        <a class="btn btn-primary" href="#/schedule" ${ready ? '' : 'aria-disabled="true" tabindex="-1"'} data-next>ถัดไป: จัดตาราง ${icon('arrowRight')}</a>
      </div>
    </div>

    <div class="grid-2" style="margin-bottom:18px">
      <div class="card">
        <div class="card-head"><div><h2>นำเข้าจากไฟล์</h2><p>ลากไฟล์มาวาง หรือกดเพื่อเลือกไฟล์</p></div></div>
        <div class="stack">
          <label class="dropzone" id="dropzone" tabindex="0" role="button" aria-describedby="dzHelp">
            <span class="dz-ico">${busy ? html`<span class="spinner"></span>` : icon('upload')}</span>
            <strong>${busy ? 'กำลังอ่านไฟล์...' : 'วางไฟล์ที่นี่ หรือกดเพื่อเลือกไฟล์'}</strong>
            <span class="muted" id="dzHelp">อ่านข้อมูลครู กลุ่มเรียน ห้องเรียน รายวิชา และการตั้งค่าจากไฟล์ให้อัตโนมัติ</span>
            <span class="file-types"><span class="badge">CSV</span><span class="badge">XLSX</span><span class="badge">JSON</span><span class="badge">PDF</span></span>
            <input type="file" id="fileInput" accept="${ACCEPT}" multiple class="sr-only" />
          </label>
          <fieldset style="border:0;padding:0;margin:0">
            <legend class="label" style="font-weight:500;margin-bottom:6px">วิธีรวมกับข้อมูลเดิม</legend>
            <div class="segmented">
              <label><input type="radio" name="mode" value="replace" ${mode === 'replace' ? 'checked' : ''} /><span>แทนที่ตารางที่มีในไฟล์</span></label>
              <label><input type="radio" name="mode" value="append" ${mode === 'append' ? 'checked' : ''} /><span>เพิ่มต่อท้ายข้อมูลเดิม</span></label>
            </div>
          </fieldset>
        </div>
      </div>
      <div class="stack">
        <div class="card">
          <div class="card-head"><div><h2>ข้อมูลตัวอย่าง</h2><p>ทดลองระบบด้วยข้อมูลสามขนาด</p></div></div>
          <div class="stack" style="gap:10px">
            ${Object.entries(SAMPLES).map(([k, s]) => html`<button class="btn btn-block btn-option" type="button" data-sample="${k}"><span><strong>ขนาด${s.label}</strong> <span class="muted">${s.description}</span></span>${icon('arrowRight')}</button>`)}
          </div>
        </div>
        <div class="card">
          <div class="card-head"><div><h2>ดาวน์โหลดแม่แบบ</h2><p>แม่แบบมีข้อมูลปัจจุบันเป็นตัวอย่าง แก้ไขแล้วนำเข้ากลับได้</p></div></div>
          <div class="row">
            <button class="btn btn-sm" type="button" data-tpl="xlsx">${icon('download')} Excel</button>
            <button class="btn btn-sm" type="button" data-tpl="csv">${icon('download')} CSV</button>
            <button class="btn btn-sm" type="button" data-tpl="json">${icon('download')} JSON</button>
            <button class="btn btn-sm" type="button" data-tpl="pdf">${icon('download')} ข้อความสำหรับทำ PDF</button>
          </div>
        </div>
      </div>
    </div>

    <div class="stack">
      ${reportHTML()}
      ${validationHTML()}
      <div id="editorHost">${dataEditorHTML()}</div>
    </div>`;
}

async function handleFiles(files, redraw) {
  if (!files.length || busy) return;
  busy = true;
  redraw();
  try {
    const { data, reports, result } = await importFiles(files);
    const base = mode === 'replace' ? { ...state.dataset } : { ...state.dataset };
    const merged = { ...base };
    for (const [k, v] of Object.entries(data)) {
      if (k === 'settings') merged.settings = { ...base.settings, ...v };
      else merged[k] = mode === 'replace' ? v : [...(base[k] || []), ...v];
    }
    const { dataset } = normalizeDataset(merged);
    state.lastImport = { at: new Date().toISOString(), reports };
    setDataset(dataset);
    if (result) {
      setResult(result);
      toast('พบตารางผลลัพธ์ในไฟล์ โหลดให้แล้ว ดูได้ที่หน้าผลลัพธ์', 'ok', 5000);
    }
    const okCount = reports.filter((r) => r.ok).length;
    toast(`อ่านไฟล์สำเร็จ ${okCount} จาก ${reports.length} ไฟล์`, okCount === reports.length ? 'ok' : 'bad');
  } catch (e) {
    toast(e.message || String(e), 'bad', 6000);
  } finally {
    busy = false;
    persist();
    redraw();
  }
}

export function mount(el) {
  const draw = () => render(el, view());
  draw();
  const unsub = subscribe((change) => {
    if (change === 'dataset' || change === 'result') draw();
  });
  bindDataEditor(el, draw);

  el.addEventListener('click', async (e) => {
    const g = e.target.closest('[data-guide]');
    if (g) return openGuide(g.dataset.guide);
    if (e.target.closest('[data-next][aria-disabled="true"]')) {
      e.preventDefault();
      return toast('กรุณานำเข้าข้อมูลและแก้ข้อผิดพลาดก่อน', 'bad');
    }
    const s = e.target.closest('[data-sample]');
    if (s) {
      const hasData = state.dataset.teachers.length > 0;
      if (hasData && !(await confirmDialog('ข้อมูลตัวอย่างจะแทนที่ข้อมูลปัจจุบันทั้งหมด ต้องการดำเนินการต่อหรือไม่', { okText: 'ใช้ข้อมูลตัวอย่าง' }))) return;
      const sample = SAMPLES[s.dataset.sample];
      const { dataset } = normalizeDataset(sample.make());
      state.lastImport = null;
      state.projectId = null;
      state.projectName = '';
      setDataset(dataset);
      toast(`โหลดข้อมูลตัวอย่างขนาด${sample.label}แล้ว`, 'ok');
      return;
    }
    const tpl = e.target.closest('[data-tpl]');
    if (tpl) {
      const ds = state.dataset.teachers.length ? state.dataset : normalizeDataset(SAMPLES.small.make()).dataset;
      ({ xlsx: exportTemplateXLSX, csv: exportTemplateCSV, json: exportTemplateJSON, pdf: exportTemplatePdfText })[tpl.dataset.tpl](ds);
      return;
    }
    if (e.target.closest('[data-clear]')) {
      if (await confirmDialog('ล้างข้อมูลนำเข้าและตารางผลลัพธ์ทั้งหมดในเบราว์เซอร์นี้ใช่หรือไม่', { danger: true, okText: 'ล้างข้อมูล' })) {
        state.lastImport = null;
        state.projectId = null;
        state.projectName = '';
        setDataset(emptyDataset());
        toast('ล้างข้อมูลแล้ว', 'ok');
      }
    }
  });
  el.addEventListener('change', (e) => {
    if (e.target.id === 'fileInput') {
      handleFiles([...e.target.files], draw);
      e.target.value = '';
    }
    if (e.target.name === 'mode') mode = e.target.value;
  });
  el.addEventListener('keydown', (e) => {
    if (e.target.id === 'dropzone' && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      $('#fileInput', el).click();
    }
  });
  el.addEventListener('dragover', (e) => {
    const dz = e.target.closest('#dropzone');
    if (!dz) return;
    e.preventDefault();
    dz.classList.add('drag');
  });
  el.addEventListener('dragleave', (e) => {
    const dz = e.target.closest('#dropzone');
    if (dz && !dz.contains(e.relatedTarget)) dz.classList.remove('drag');
  });
  el.addEventListener('drop', (e) => {
    const dz = e.target.closest('#dropzone');
    if (!dz) return;
    e.preventDefault();
    dz.classList.remove('drag');
    handleFiles([...e.dataTransfer.files], draw);
  });
  return unsub;
}
