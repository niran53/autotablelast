// จุดเริ่มต้นของเว็บ: ตั้งค่าโครงหน้า เมนู ธีม และเปลี่ยนหน้าตาม URL (#/...)
import { icon } from './ui/icons.js';
import { state, subscribe, getPrefs, setPrefs } from './core/store.js';
import { openGuide } from './ui/guide.js';
import { openDbDialog, updateDbStatus } from './ui/db-dialog.js';
import './core/runner.js';
import * as home from './pages/home.js';
import * as importPage from './pages/import.js';
import * as schedule from './pages/schedule.js';
import * as result from './pages/result.js';

const ROUTES = {
  home: { page: home, title: 'ภาพรวม' },
  import: { page: importPage, title: 'นำเข้าข้อมูล' },
  schedule: { page: schedule, title: 'จัดตาราง' },
  result: { page: result, title: 'ผลลัพธ์และส่งออก' },
};

let unmount = null;

function currentRoute() {
  const m = /^#\/([a-z]+)/.exec(location.hash);
  return m && ROUTES[m[1]] ? m[1] : 'home';
}

function navigate() {
  const name = currentRoute();
  const route = ROUTES[name];
  if (typeof unmount === 'function') unmount();
  const view = document.getElementById('view');
  const el = document.createElement('div');
  view.replaceChildren(el);
  unmount = route.page.mount(el);
  document.title = `${route.title} | ระบบจัดตารางสอนอัตโนมัติ`;
  document.querySelectorAll('[data-route]').forEach((a) => {
    if (a.dataset.route === name) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  closeNav();
  window.scrollTo(0, 0);
  document.getElementById('main').focus({ preventScroll: true });
}

function closeNav() {
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('navBackdrop').hidden = true;
  document.getElementById('navToggle').setAttribute('aria-expanded', 'false');
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const btn = document.getElementById('themeToggle');
  btn.innerHTML = String(icon(theme === 'dark' ? 'sun' : 'moon'));
  btn.setAttribute('aria-label', theme === 'dark' ? 'เปลี่ยนเป็นโหมดสว่าง' : 'เปลี่ยนเป็นโหมดมืด');
  document.querySelector('meta[name="theme-color"]').setAttribute('content', theme === 'dark' ? '#1a232b' : '#2f6f8f');
}

function applySize(size) {
  document.documentElement.dataset.size = size;
  document.querySelectorAll('.size-switch button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.size === size)));
}

function updateBrand() {
  document.getElementById('brandTerm').textContent = `ภาคเรียน ${state.dataset.settings.term || '-'}`;
}

function init() {
  // ไอคอนในโครงหน้า
  document.getElementById('navToggle').innerHTML = String(icon('menu'));
  document.getElementById('dbButton').innerHTML = String(icon('database'));
  document.getElementById('guideButton').innerHTML = `${icon('book')}<span class="label">คู่มือการใช้งาน</span>`;
  document.getElementById('guideButton2').innerHTML = `${icon('book')} คู่มือการใช้งาน`;
  document.querySelectorAll('[data-icon]').forEach((n) => {
    n.innerHTML = String(icon(n.dataset.icon));
  });

  const prefs = getPrefs();
  const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  applyTheme(prefs.theme || (prefersDark ? 'dark' : 'light'));
  applySize(prefs.size || 'md');

  document.getElementById('themeToggle').addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    setPrefs({ theme: next });
    applyTheme(next);
  });
  document.querySelectorAll('.size-switch button').forEach((b) =>
    b.addEventListener('click', () => {
      setPrefs({ size: b.dataset.size });
      applySize(b.dataset.size);
    }),
  );
  document.getElementById('guideButton').addEventListener('click', () => openGuide());
  document.getElementById('guideButton2').addEventListener('click', () => openGuide());
  document.getElementById('dbButton').addEventListener('click', () => openDbDialog());
  document.getElementById('navToggle').addEventListener('click', () => {
    const sb = document.getElementById('sidebar');
    const open = !sb.classList.contains('open');
    sb.classList.toggle('open', open);
    document.getElementById('navBackdrop').hidden = !open;
    document.getElementById('navToggle').setAttribute('aria-expanded', String(open));
  });
  document.getElementById('navBackdrop').addEventListener('click', closeNav);

  subscribe((change) => {
    if (change === 'dataset') updateBrand();
    if (change === 'dataset' || change === 'result') updateDbStatus();
  });
  updateBrand();
  updateDbStatus();
  window.addEventListener('hashchange', navigate);
  navigate();

  // แจ้งเตือนเมื่อปิดหน้าเว็บระหว่างจัดตาราง
  window.addEventListener('beforeunload', (e) => {
    if (state.run && state.run.status === 'running') {
      e.preventDefault();
      e.returnValue = '';
    }
  });
}

init();
