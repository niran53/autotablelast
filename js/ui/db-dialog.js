// หน้าต่างตั้งค่าและจัดการข้อมูลบน Supabase
import { html, $, fmtDateTime } from './dom.js';
import { icon } from './icons.js';
import { openModal, toast, confirmDialog } from './feedback.js';
import * as db from '../core/supabase.js';
import { state, setDataset, persist, emit } from '../core/store.js';
import { normalizeDataset } from '../core/model.js';

export function updateDbStatus() {
  const el = document.getElementById('dbStatus');
  if (!el) return;
  const on = db.isConfigured();
  el.classList.toggle('on', on);
  el.innerHTML = String(html`<span class="dot" aria-hidden="true"></span><span>${on ? `Supabase: ตั้งค่าแล้ว${state.projectName ? ` (${state.projectName})` : ''}` : 'บันทึกในเบราว์เซอร์นี้'}</span>`);
}

export function openDbDialog() {
  const cfg = db.getConfig();
  openModal({
    title: 'ฐานข้อมูล Supabase',
    wide: true,
    body: html`<div class="stack">
      <div class="alert alert-info">${icon('info')}<div class="alert-body">ไม่บังคับ ถ้าไม่ตั้งค่า เว็บยังทำงานได้และบันทึกข้อมูลในเบราว์เซอร์นี้ การตั้งค่า Supabase ช่วยให้เปิดข้อมูลจากเครื่องอื่นได้ (ต้องรันไฟล์ supabase/schema.sql ก่อน)</div></div>
      <form id="dbForm" class="form-grid">
        <div class="field full"><label for="dbUrl">Project URL</label><input class="input" id="dbUrl" name="url" placeholder="https://xxxx.supabase.co" value="${cfg.url}" autocomplete="off" /></div>
        <div class="field full"><label for="dbKey">anon public key</label><input class="input" id="dbKey" name="key" placeholder="eyJhbGciOi..." value="${cfg.key}" autocomplete="off" /><span class="hint">ใช้ anon key เท่านั้น ห้ามใช้ service_role key บนหน้าเว็บ</span></div>
        <div class="full row"><button class="btn btn-primary" type="submit">${icon('save')} บันทึกและทดสอบการเชื่อมต่อ</button><span id="dbTest" aria-live="polite"></span></div>
      </form>
      <div class="card" style="padding:16px">
        <div class="card-head"><div><h3>ชุดข้อมูลบนฐานข้อมูล</h3><p>บันทึกข้อมูลปัจจุบัน หรือโหลดชุดข้อมูลที่เคยบันทึกไว้</p></div></div>
        <form id="saveProjectForm" class="row" style="margin-bottom:12px">
          <label class="sr-only" for="projName">ชื่อชุดข้อมูล</label>
          <input class="input" id="projName" style="flex:1;min-width:200px" placeholder="ชื่อชุดข้อมูล เช่น แผนกคอมพิวเตอร์ 1/2569" value="${state.projectName || `แผนกคอมพิวเตอร์ ${state.dataset.settings.term || ''}`.trim()}" />
          <button class="btn btn-outline" type="submit">${icon('cloud')} บันทึกข้อมูลปัจจุบัน</button>
        </form>
        <div id="projectList"><p class="muted">กดบันทึกการตั้งค่าเพื่อโหลดรายการ</p></div>
      </div>
    </div>`,
    footer: html`<button class="btn" type="button" data-close>ปิด</button>`,
    onOpen(modal) {
      const listEl = $('#projectList', modal);
      const refresh = async () => {
        if (!db.isConfigured()) return;
        listEl.innerHTML = '<div class="row"><span class="spinner"></span> กำลังโหลด</div>';
        try {
          const rows = await db.listProjects();
          listEl.innerHTML = String(
            rows.length
              ? html`<div class="table-wrap"><table class="table"><thead><tr><th>ชื่อชุดข้อมูล</th><th>แก้ไขล่าสุด</th><th class="actions"><span class="sr-only">จัดการ</span></th></tr></thead><tbody>${rows.map(
                  (r) => html`<tr><td>${r.name}${r.id === state.projectId ? html` <span class="badge badge-primary">กำลังใช้</span>` : ''}</td><td>${fmtDateTime(r.updated_at)}</td><td class="actions"><button class="btn btn-sm" type="button" data-load="${r.id}">โหลด</button> <button class="btn btn-ghost btn-sm" type="button" data-remove="${r.id}" aria-label="ลบ ${r.name}">${icon('trash')}</button></td></tr>`,
                )}</tbody></table></div>`
              : html`<p class="muted">ยังไม่มีชุดข้อมูลบนฐานข้อมูล</p>`,
          );
        } catch (e) {
          listEl.innerHTML = String(html`<div class="alert alert-bad">${icon('alert')}<div class="alert-body">${e.message}</div></div>`);
        }
      };
      $('#dbForm', modal).addEventListener('submit', async (e) => {
        e.preventDefault();
        const out = $('#dbTest', modal);
        db.saveConfig(e.target.url.value, e.target.key.value);
        updateDbStatus();
        if (!db.isConfigured()) {
          out.innerHTML = String(html`<span class="badge">ล้างการตั้งค่าแล้ว ใช้การบันทึกในเบราว์เซอร์</span>`);
          return;
        }
        out.innerHTML = '<span class="spinner"></span>';
        try {
          await db.testConnection();
          out.innerHTML = String(html`<span class="badge badge-ok">${icon('check')} เชื่อมต่อสำเร็จ</span>`);
          refresh();
        } catch (err) {
          out.innerHTML = String(html`<span class="badge badge-bad">${err.message}</span>`);
        }
      });
      $('#saveProjectForm', modal).addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!db.isConfigured()) return toast('กรุณาตั้งค่าการเชื่อมต่อก่อน', 'bad');
        const name = $('#projName', modal).value.trim() || 'ชุดข้อมูลไม่มีชื่อ';
        try {
          const row = await db.saveProject({ id: state.projectId, name, dataset: state.dataset });
          state.projectId = row.id;
          state.projectName = row.name;
          persist();
          updateDbStatus();
          toast('บันทึกชุดข้อมูลขึ้น Supabase แล้ว', 'ok');
          refresh();
        } catch (err) {
          toast(err.message, 'bad', 6000);
        }
      });
      listEl.addEventListener('click', async (e) => {
        const load = e.target.closest('[data-load]');
        const remove = e.target.closest('[data-remove]');
        try {
          if (load) {
            const row = await db.loadProject(load.dataset.load);
            const { dataset } = normalizeDataset(row.dataset);
            state.projectId = row.id;
            state.projectName = row.name;
            setDataset(dataset);
            updateDbStatus();
            toast(`โหลด "${row.name}" แล้ว`, 'ok');
            refresh();
            emit('dataset');
          }
          if (remove && (await confirmDialog('ลบชุดข้อมูลนี้ออกจากฐานข้อมูลใช่หรือไม่ (ลบแล้วกู้คืนไม่ได้)', { danger: true, okText: 'ลบถาวร' }))) {
            await db.deleteProject(remove.dataset.remove);
            if (state.projectId === remove.dataset.remove) {
              state.projectId = null;
              state.projectName = '';
              persist();
            }
            toast('ลบแล้ว', 'ok');
            refresh();
          }
        } catch (err) {
          toast(err.message, 'bad', 6000);
        }
      });
      refresh();
    },
  });
}
