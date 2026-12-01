// สถานะของแอปพลิเคชัน และการบันทึกลงเบราว์เซอร์ (localStorage) อัตโนมัติ
import { emptyDataset } from './schema.js';
import { normalizeDataset } from './model.js';

const KEY = 'auto-timetable:v1';
const listeners = new Set();

function safeGet(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function load() {
  const raw = safeGet(KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

const saved = load();

export const state = {
  dataset: saved?.dataset || emptyDataset(),
  result: saved?.result || null,
  projectId: saved?.projectId || null,
  projectName: saved?.projectName || '',
  lastImport: saved?.lastImport || null,
  validation: null,
  run: { status: 'idle' },
};

let saveTimer = null;
export function persist() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const ok = safeSet(KEY, JSON.stringify({ dataset: state.dataset, result: state.result, projectId: state.projectId, projectName: state.projectName, lastImport: state.lastImport }));
    if (!ok) console.warn('บันทึกลงเบราว์เซอร์ไม่สำเร็จ (พื้นที่อาจเต็ม)');
  }, 150);
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function emit(change) {
  listeners.forEach((fn) => fn(change));
}

/** ตรวจข้อมูลใหม่ทุกครั้งที่ข้อมูลเปลี่ยน */
export function revalidate() {
  const r = normalizeDataset(state.dataset);
  state.validation = r;
  return r;
}

export function setDataset(ds, { keepResult = false } = {}) {
  state.dataset = ds;
  if (!keepResult) state.result = null;
  revalidate();
  persist();
  emit('dataset');
}

export function setResult(result) {
  state.result = result;
  persist();
  emit('result');
}

export function updateTable(key, rows) {
  state.dataset = { ...state.dataset, [key]: rows };
  state.result = null;
  revalidate();
  persist();
  emit('dataset');
}

export function updateSettings(settings) {
  state.dataset = { ...state.dataset, settings: { ...state.dataset.settings, ...settings } };
  state.result = null;
  revalidate();
  persist();
  emit('dataset');
}

// การตั้งค่าส่วนตัว (ธีม ขนาดตัวอักษร การเชื่อมต่อฐานข้อมูล)
const PREF_KEY = 'auto-timetable:prefs';
export function getPrefs() {
  try {
    return JSON.parse(safeGet(PREF_KEY) || '{}');
  } catch {
    return {};
  }
}
export function setPrefs(patch) {
  const p = { ...getPrefs(), ...patch };
  safeSet(PREF_KEY, JSON.stringify(p));
  return p;
}

revalidate();
