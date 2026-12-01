// ควบคุมการจัดตาราง: เริ่ม ยกเลิก ลองใหม่ และเก็บสถานะ/บันทึกการทำงาน
import { state, emit, setResult } from './store.js';
import { normalizeDataset, analyzeDataset } from './model.js';
import { buildTimeModel } from './time.js';
import { verifyResult } from '../scheduler/verify.js';

const PHASES = {
  construct: 'กำลังสร้างตารางเริ่มต้น',
  improve: 'กำลังปรับปรุงตารางให้ดีที่สุด',
  finalize: 'กำลังสรุปผลและตรวจเงื่อนไข',
};

export const run = {
  status: 'idle',
  startedAt: 0,
  endedAt: 0,
  progress: null,
  logs: [],
  seed: null,
  timeLimitMs: 0,
  summary: null,
  phaseText: '',
};
state.run = run;

let worker = null;
let lastPhase = '';
let lastAttempt = 0;

function log(text, level = 'info') {
  const t = run.startedAt ? (performance.now() - run.startedAt) / 1000 : 0;
  run.logs.push({ t, text, level });
  if (run.logs.length > 200) run.logs.shift();
}

function notify() {
  emit('run');
}

export function suggestedTimeLimit(dataset) {
  const units = dataset.subjects.reduce((a, s) => a + (s.combined ? 1 : (s.groups?.length || dataset.groups.length)), 0);
  if (units <= 40) return 10000;
  if (units <= 90) return 20000;
  if (units <= 180) return 40000;
  return 60000;
}

function finish(status) {
  run.status = status;
  run.endedAt = performance.now();
  if (worker) {
    worker.terminate();
    worker = null;
  }
  notify();
}

function onResult(result, dataset) {
  run.phaseText = PHASES.finalize;
  const verification = verifyResult(dataset, result);
  run.summary = {
    hardFailed: verification.hardFailed,
    softFailed: verification.softFailed,
    hardTotal: verification.checks.filter((c) => c.type === 'hard').length,
    softTotal: verification.checks.filter((c) => c.type === 'soft').length,
    lessons: result.lessons.filter((l) => l.placed).length,
    unplaced: result.lessons.filter((l) => !l.placed).length,
    score: result.score.total,
    elapsedMs: result.meta.elapsedMs,
    attempts: result.meta.attempts,
    iterations: result.meta.iterations,
  };
  setResult(result);
  if (verification.hardFailed === 0) log(`จัดตารางสำเร็จ ผ่านเงื่อนไขบังคับครบ ${run.summary.hardTotal} ข้อ และเงื่อนไขที่ควรทำ ${run.summary.softTotal - run.summary.softFailed}/${run.summary.softTotal} ข้อ`, 'ok');
  else log(`จัดตารางเสร็จ แต่มีเงื่อนไขบังคับไม่ผ่าน ${verification.hardFailed} ข้อ ดูรายละเอียดที่หน้าผลลัพธ์`, 'bad');
  finish('done');
}

/** เริ่มจัดตาราง */
export async function startRun({ timeLimitMs, newSeed = true } = {}) {
  if (run.status === 'running' || run.status === 'checking') return;
  run.logs = [];
  run.summary = null;
  run.progress = null;
  run.startedAt = performance.now();
  run.endedAt = 0;
  run.status = 'checking';
  run.phaseText = 'กำลังตรวจข้อมูล';
  lastPhase = '';
  lastAttempt = 0;
  log('เริ่มตรวจสอบข้อมูลนำเข้า');
  notify();

  const { dataset, errors, warnings } = normalizeDataset(state.dataset);
  if (errors.length) {
    errors.slice(0, 10).forEach((e) => log(e, 'bad'));
    log('หยุดการทำงาน: ข้อมูลยังมีข้อผิดพลาด แก้ไขที่หน้านำเข้าข้อมูล', 'bad');
    return finish('failed');
  }
  const an = analyzeDataset(dataset, buildTimeModel(dataset.settings));
  const blocking = an.issues.filter((i) => i.level === 'error');
  if (blocking.length) {
    blocking.forEach((i) => log(i.text, 'bad'));
    log('หยุดการทำงาน: ข้อมูลเป็นไปไม่ได้ตามเงื่อนไข', 'bad');
    return finish('failed');
  }
  if (warnings.length) log(`ข้อมูลมีคำเตือน ${warnings.length} รายการ (จัดตารางต่อได้)`, 'warn');
  log(`ข้อมูลถูกต้อง: ครู ${dataset.teachers.length} คน, กลุ่มเรียน ${dataset.groups.length} กลุ่ม, ห้อง ${dataset.rooms.length} ห้อง, รายวิชา ${dataset.subjects.length} วิชา`, 'ok');

  run.timeLimitMs = timeLimitMs || suggestedTimeLimit(dataset);
  run.seed = newSeed || run.seed === null ? Math.floor(Math.random() * 1e9) : run.seed;
  run.status = 'running';
  run.phaseText = PHASES.construct;
  log(`เริ่มจัดตาราง (เวลาค้นหาสูงสุด ${Math.round(run.timeLimitMs / 1000)} วินาที, ชุดสุ่มหมายเลข ${run.seed})`);
  notify();

  const onProgress = (p) => {
    run.progress = p;
    run.phaseText = PHASES[p.phase] || p.phase;
    if (p.attempt !== lastAttempt) {
      lastAttempt = p.attempt;
      if (p.attempt > 1) log(`เริ่มรอบที่ ${p.attempt} เพื่อหาตารางที่ดีกว่า (ดีที่สุดตอนนี้: คะแนนโทษ ${p.bestScore ?? '-'})`);
    }
    if (p.phase !== lastPhase) {
      lastPhase = p.phase;
      if (p.phase === 'improve' && p.attempt === 1) log('สร้างตารางเริ่มต้นเสร็จ กำลังปรับปรุง');
    }
    emit('progress');
  };

  const options = { timeLimitMs: run.timeLimitMs, seed: run.seed };
  try {
    worker = new Worker(new URL('../scheduler/worker.js', import.meta.url), { type: 'module' });
  } catch {
    worker = null;
  }
  if (worker) {
    let gotMessage = false;
    worker.onmessage = (ev) => {
      gotMessage = true;
      const msg = ev.data;
      if (msg.type === 'progress') onProgress(msg.progress);
      else if (msg.type === 'done') onResult(msg.result, dataset);
      else if (msg.type === 'error') {
        msg.errors.forEach((e) => log(e, 'bad'));
        finish('failed');
      }
    };
    worker.onerror = (ev) => {
      if (!gotMessage) {
        // เบราว์เซอร์ไม่รองรับ Worker แบบโมดูล ใช้การคำนวณบนหน้าเว็บแทน
        worker = null;
        runInline(dataset, options, onProgress);
        return;
      }
      log(`เกิดข้อผิดพลาด: ${ev.message || 'ไม่ทราบสาเหตุ'}`, 'bad');
      finish('failed');
    };
    worker.postMessage({ type: 'solve', dataset, options });
  } else runInline(dataset, options, onProgress);
}

async function runInline(dataset, options, onProgress) {
  log('เบราว์เซอร์นี้ไม่รองรับการคำนวณเบื้องหลัง หน้าจออาจหยุดตอบสนองชั่วครู่', 'warn');
  notify();
  await new Promise((r) => setTimeout(r, 50));
  try {
    const { solve } = await import('../scheduler/solver.js');
    const out = solve(dataset, { ...options, onProgress });
    if (run.status !== 'running') return;
    if (!out.ok) {
      out.errors.forEach((e) => log(e, 'bad'));
      finish('failed');
    } else onResult(out.result, dataset);
  } catch (e) {
    log(`เกิดข้อผิดพลาด: ${e.message}`, 'bad');
    finish('failed');
  }
}

export function cancelRun() {
  if (run.status !== 'running' && run.status !== 'checking') return;
  log('ผู้ใช้ยกเลิกการจัดตาราง', 'warn');
  finish('cancelled');
}

export function elapsedMs() {
  if (!run.startedAt) return 0;
  return (run.endedAt || performance.now()) - run.startedAt;
}
