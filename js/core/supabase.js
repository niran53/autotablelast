// เชื่อมต่อ Supabase ผ่าน REST API (PostgREST) โดยตรง ไม่ต้องติดตั้งไลบรารีเพิ่ม
// ตารางที่ใช้: projects (ชุดข้อมูลนำเข้า) และ timetables (ผลการจัดตาราง) ดูไฟล์ supabase/schema.sql
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '../config.js';
import { getPrefs, setPrefs } from './store.js';

export function getConfig() {
  const p = getPrefs();
  return {
    url: (p.supabaseUrl || SUPABASE_URL || '').replace(/\/+$/, ''),
    key: p.supabaseKey || SUPABASE_ANON_KEY || '',
  };
}

export function saveConfig(url, key) {
  setPrefs({ supabaseUrl: url.trim(), supabaseKey: key.trim() });
}

export function isConfigured() {
  const c = getConfig();
  return Boolean(c.url && c.key);
}

async function request(path, { method = 'GET', body, prefer } = {}) {
  const { url, key } = getConfig();
  if (!url || !key) throw new Error('ยังไม่ได้ตั้งค่าการเชื่อมต่อ Supabase');
  const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
  if (prefer) headers.Prefer = prefer;
  let res;
  try {
    res = await fetch(`${url}/rest/v1/${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  } catch (e) {
    throw new Error('เชื่อมต่อ Supabase ไม่ได้ ตรวจสอบ URL และการเชื่อมต่ออินเทอร์เน็ต');
  }
  if (!res.ok) {
    let msg = `${res.status} ${res.statusText}`;
    try {
      const j = await res.json();
      msg = j.message || j.hint || msg;
      if (j.code === '42P01' || /relation .* does not exist|Could not find the table/i.test(msg)) msg = 'ยังไม่ได้สร้างตารางในฐานข้อมูล กรุณารันไฟล์ supabase/schema.sql ใน SQL Editor ของ Supabase';
    } catch {
      /* ไม่ใช่ JSON */
    }
    throw new Error(`Supabase: ${msg}`);
  }
  if (res.status === 204) return null;
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

export async function testConnection() {
  await request('projects?select=id&limit=1');
  return true;
}

export async function listProjects() {
  return request('projects?select=id,name,updated_at&order=updated_at.desc&limit=100');
}

export async function loadProject(id) {
  const rows = await request(`projects?id=eq.${encodeURIComponent(id)}&select=*`);
  if (!rows || !rows.length) throw new Error('ไม่พบชุดข้อมูลนี้ในฐานข้อมูล');
  return rows[0];
}

export async function saveProject({ id, name, dataset }) {
  const body = { name, dataset, updated_at: new Date().toISOString() };
  if (id) {
    const rows = await request(`projects?id=eq.${encodeURIComponent(id)}`, { method: 'PATCH', body, prefer: 'return=representation' });
    if (rows && rows.length) return rows[0];
  }
  const rows = await request('projects', { method: 'POST', body, prefer: 'return=representation' });
  return rows[0];
}

export async function deleteProject(id) {
  await request(`projects?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function saveTimetable({ projectId, name, result, verification }) {
  const body = {
    project_id: projectId || null,
    name,
    term: result.term || '',
    result,
    verification,
    score: result.score.total,
    hard_failed: verification.hardFailed,
  };
  const rows = await request('timetables', { method: 'POST', body, prefer: 'return=representation' });
  return rows[0];
}

export async function listTimetables(projectId) {
  const filter = projectId ? `project_id=eq.${encodeURIComponent(projectId)}&` : '';
  return request(`timetables?${filter}select=id,name,term,score,hard_failed,created_at&order=created_at.desc&limit=50`);
}

export async function loadTimetable(id) {
  const rows = await request(`timetables?id=eq.${encodeURIComponent(id)}&select=*`);
  if (!rows || !rows.length) throw new Error('ไม่พบตารางนี้ในฐานข้อมูล');
  return rows[0];
}
