// หน้าต่าง (modal) ยืนยัน และข้อความแจ้งเตือนชั่วคราว
import { html, esc } from './dom.js';
import { icon } from './icons.js';

let lastFocus = null;

/**
 * เปิดหน้าต่าง
 * opts: { title, body (html), footer (html), wide, onOpen(el), onClose() }
 * คืนฟังก์ชันปิด
 */
export function openModal({ title, body, footer = '', wide = false, onOpen, onClose }) {
  const root = document.getElementById('modalRoot');
  lastFocus = document.activeElement;
  const wrap = document.createElement('div');
  wrap.className = 'modal-backdrop';
  wrap.innerHTML = String(html`
    <div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true" aria-labelledby="modalTitle">
      <div class="modal-head">
        <h2 id="modalTitle">${title}</h2>
        <button class="icon-btn" type="button" data-close aria-label="ปิดหน้าต่าง">${icon('close')}</button>
      </div>
      <div class="modal-body">${body}</div>
      ${footer ? html`<div class="modal-foot">${footer}</div>` : ''}
    </div>`);
  root.appendChild(wrap);
  document.body.style.overflow = 'hidden';
  const modal = wrap.querySelector('.modal');
  const close = () => {
    wrap.remove();
    document.removeEventListener('keydown', onKey);
    if (!root.children.length) document.body.style.overflow = '';
    if (lastFocus && lastFocus.focus) lastFocus.focus();
    if (onClose) onClose();
  };
  const onKey = (e) => {
    if (e.key === 'Escape') close();
    if (e.key === 'Tab') {
      const f = [...modal.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter((x) => !x.disabled && x.offsetParent !== null);
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) {
        e.preventDefault();
        f[f.length - 1].focus();
      } else if (!e.shiftKey && document.activeElement === f[f.length - 1]) {
        e.preventDefault();
        f[0].focus();
      }
    }
  };
  document.addEventListener('keydown', onKey);
  wrap.addEventListener('mousedown', (e) => {
    if (e.target === wrap) close();
  });
  wrap.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', close));
  const first = modal.querySelector('input, select, textarea') || modal.querySelector('[data-close]');
  setTimeout(() => first && first.focus(), 30);
  if (onOpen) onOpen(modal, close);
  return close;
}

export function confirmDialog(message, { title = 'ยืนยันการทำรายการ', okText = 'ยืนยัน', danger = false } = {}) {
  return new Promise((resolve) => {
    let answered = false;
    openModal({
      title,
      body: html`<p>${message}</p>`,
      footer: html`<button class="btn" type="button" data-close>ยกเลิก</button><button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" type="button" data-ok>${okText}</button>`,
      onOpen(modal, close) {
        modal.querySelector('[data-ok]').addEventListener('click', () => {
          answered = true;
          close();
          resolve(true);
        });
      },
      onClose() {
        if (!answered) resolve(false);
      },
    });
  });
}

export function toast(message, type = 'info', ms = 3800) {
  const region = document.getElementById('toastRegion');
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  const ico = type === 'ok' ? 'check' : type === 'bad' ? 'alert' : 'info';
  el.innerHTML = `${icon(ico)}<div>${esc(message)}</div>`;
  region.appendChild(el);
  setTimeout(() => el.remove(), ms);
}
