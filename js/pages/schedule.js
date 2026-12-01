// หน้าจัดตาราง: ปุ่ม เริ่ม ยกเลิก ลองใหม่ เปิดดูผล พร้อมสถานะและเวลาที่ใช้
import { html, render, $, fmtNumber } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { toast } from '../ui/feedback.js';
import { state, subscribe } from '../core/store.js';
import { run, startRun, cancelRun, elapsedMs, suggestedTimeLimit } from '../core/runner.js';
import { formatDuration } from '../core/time.js';

let timeChoice = 'auto';

const STATUS = {
  idle: { text: 'พร้อมเริ่ม', badge: 'badge', icon: 'play' },
  checking: { text: 'กำลังตรวจข้อมูล', badge: 'badge-info', icon: 'search' },
  running: { text: 'กำลังจัดตาราง', badge: 'badge-primary', icon: 'cpu' },
  done: { text: 'จัดตารางเสร็จแล้ว', badge: 'badge-ok', icon: 'check' },
  cancelled: { text: 'ยกเลิกแล้ว', badge: 'badge-warn', icon: 'stop' },
  failed: { text: 'จัดตารางไม่สำเร็จ', badge: 'badge-bad', icon: 'alert' },
};

function isBusy() {
  return run.status === 'running' || run.status === 'checking';
}

function limitMs() {
  return timeChoice === 'auto' ? suggestedTimeLimit(state.dataset) : Number(timeChoice) * 1000;
}

function summaryHTML() {
  const s = run.summary;
  if (!s || run.status !== 'done') return '';
  const allOk = s.hardFailed === 0;
  return html`<div class="alert ${allOk ? 'alert-ok' : 'alert-warn'}" role="status">
    ${icon(allOk ? 'check' : 'alert')}
    <div class="alert-body">
      <div class="alert-title">${allOk ? 'จัดตารางสำเร็จ ตารางพร้อมใช้งาน' : 'จัดตารางเสร็จ แต่ยังมีเงื่อนไขบังคับที่ไม่ผ่าน'}</div>
      จัดได้ ${s.lessons} ช่วงคาบ${s.unplaced ? ` (ค้าง ${s.unplaced} ช่วง)` : ''} ใช้เวลา ${(s.elapsedMs / 1000).toFixed(1)} วินาที
      ผ่านเงื่อนไขบังคับ ${s.hardTotal - s.hardFailed}/${s.hardTotal} ข้อ เงื่อนไขที่ควรทำ ${s.softTotal - s.softFailed}/${s.softTotal} ข้อ
      ${allOk ? '' : html`<br />ลองกด "ลองใหม่" เพิ่มเวลาค้นหา หรือปรับข้อมูลตามรายงานในหน้าผลลัพธ์`}
    </div>
  </div>`;
}

function view() {
  const ds = state.dataset;
  const v = state.validation;
  const hasData = ds.teachers.length && ds.groups.length && ds.subjects.length;
  const ready = hasData && v && !v.errors.length;
  const st = STATUS[run.status] || STATUS.idle;
  const busy = isBusy();
  const p = run.progress;
  const pct = run.status === 'done' ? 100 : p ? Math.round(p.percent) : 0;
  const sug = Math.round(suggestedTimeLimit(ds) / 1000);
  return html`
    <div class="page-head">
      <div>
        <div class="eyebrow">ขั้นที่ 2</div>
        <h1>จัดตาราง</h1>
        <p>กด "เริ่ม" ให้ระบบจัดตารางอัตโนมัติ ระหว่างทำงานจะแสดงสถานะและเวลาที่ใช้ เปลี่ยนไปหน้าอื่นได้ การจัดตารางจะทำงานต่อเบื้องหลัง</p>
      </div>
    </div>

    ${!ready
      ? html`<div class="alert alert-warn" style="margin-bottom:18px">${icon('alert')}<div class="alert-body"><div class="alert-title">${hasData ? `ข้อมูลยังมีข้อผิดพลาด ${v.errors.length} รายการ` : 'ยังไม่มีข้อมูลสำหรับจัดตาราง'}</div>กรุณาไปที่ <a href="#/import">หน้านำเข้าข้อมูล</a> เพื่อ${hasData ? 'แก้ไขข้อมูล' : 'นำเข้าไฟล์หรือใช้ข้อมูลตัวอย่าง'}</div></div>`
      : ''}

    <div class="grid-run" style="margin-bottom:18px">
      <div class="card run-panel" aria-labelledby="runTitle">
        <div class="card-head" style="margin-bottom:0">
          <div><h2 id="runTitle">ควบคุมการจัดตาราง</h2><p>ภาคเรียน ${ds.settings.term || '-'} | ครู ${ds.teachers.length} คน กลุ่มเรียน ${ds.groups.length} กลุ่ม ห้อง ${ds.rooms.length} ห้อง รายวิชา ${ds.subjects.length} วิชา</p></div>
        </div>
        <div class="run-controls">
          <button class="btn btn-primary btn-lg" type="button" data-act="start" ${!ready || busy ? 'disabled' : ''}>${icon('play')} เริ่ม</button>
          <button class="btn btn-danger btn-lg" type="button" data-act="cancel" ${busy ? '' : 'disabled'}>${icon('stop')} ยกเลิก</button>
          <button class="btn btn-lg" type="button" data-act="retry" ${!ready || busy || !['done', 'cancelled', 'failed'].includes(run.status) ? 'disabled' : ''}>${icon('refresh')} ลองใหม่</button>
          <button class="btn btn-success btn-lg" type="button" data-act="view" ${state.result && !busy ? '' : 'disabled'}>${icon('eye')} เปิดดูผล</button>
        </div>

        <div class="run-status" aria-live="polite">
          ${busy ? html`<span class="spinner" aria-hidden="true"></span>` : html`<span class="badge ${st.badge}">${icon(st.icon)}</span>`}
          <span class="state" id="runState">${st.text}</span>
          <span class="muted" id="runPhase">${busy ? run.phaseText : ''}</span>
          <span class="spacer"></span>
          <span class="sr-only">เวลาที่ใช้</span>
          <span class="timer" id="runTimer" aria-label="เวลาที่ใช้">${formatDuration(elapsedMs())}</span>
        </div>

        <div>
          <div class="row" style="justify-content:space-between;margin-bottom:6px;font-size:.88rem">
            <span class="muted">ความคืบหน้า (ตามเวลาค้นหาสูงสุด)</span>
            <span id="runPct">${pct}%</span>
          </div>
          <div class="progress ${run.status === 'done' ? (run.summary?.hardFailed ? 'bad' : 'ok') : ''} ${run.status === 'checking' ? 'indeterminate' : ''}" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-label="ความคืบหน้าการจัดตาราง" id="runProgress">
            <div class="progress-bar" style="width:${run.status === 'checking' ? 35 : pct}%"></div>
          </div>
        </div>

        <div class="metrics">
          <div class="metric"><div class="k">รอบการค้นหา</div><div class="v" id="mAttempt">${p ? p.attempt : '-'}</div></div>
          <div class="metric"><div class="k">จำนวนการปรับปรุง</div><div class="v" id="mIter">${p ? fmtNumber(p.iterations) : '-'}</div></div>
          <div class="metric"><div class="k">คะแนนโทษ (0 = ดีที่สุด)</div><div class="v" id="mScore">${p && p.bestScore !== null ? fmtNumber(p.bestScore) : '-'}</div></div>
          <div class="metric"><div class="k">คาบที่ยังจัดไม่ได้</div><div class="v" id="mUnplaced">${p && p.unplaced !== null ? p.unplaced : '-'}</div></div>
        </div>

        <div id="runSummary">${summaryHTML()}</div>
      </div>

      <div class="stack">
        <div class="card">
          <div class="card-head"><div><h3>เวลาค้นหาสูงสุด</h3><p>ระบบจะหยุดเองเมื่อได้ตารางที่ดีที่สุด</p></div></div>
          <div class="field">
            <label for="timeLimit" class="sr-only">เวลาค้นหาสูงสุด</label>
            <select class="select" id="timeLimit" ${busy ? 'disabled' : ''}>
              <option value="auto" ${timeChoice === 'auto' ? 'selected' : ''}>อัตโนมัติตามขนาดข้อมูล (${sug} วินาที)</option>
              ${[5, 10, 20, 40, 60, 120].map((s) => html`<option value="${s}" ${String(s) === timeChoice ? 'selected' : ''}>${s} วินาที</option>`)}
            </select>
          </div>
        </div>
        <div class="card">
          <div class="card-head"><div><h3>บันทึกการทำงาน</h3></div></div>
          <ol class="log" id="runLog" aria-live="polite">${run.logs.length ? run.logs.map((l) => html`<li><time>${l.t.toFixed(1)} วิ</time><span style="color:${l.level === 'bad' ? 'var(--danger)' : l.level === 'ok' ? 'var(--success)' : l.level === 'warn' ? 'var(--warning)' : 'inherit'}">${l.text}</span></li>`) : html`<li class="muted">ยังไม่เริ่มทำงาน</li>`}</ol>
        </div>
      </div>
    </div>`;
}

export function mount(el) {
  const draw = () => {
    render(el, view());
    const log = $('#runLog', el);
    if (log) log.scrollTop = log.scrollHeight;
  };
  draw();

  // อัปเดตเฉพาะตัวเลขระหว่างทำงาน ไม่วาดหน้าใหม่ทั้งหมด
  const updateLive = () => {
    const p = run.progress;
    const set = (id, v) => {
      const n = $(`#${id}`, el);
      if (n) n.textContent = v;
    };
    set('runTimer', formatDuration(elapsedMs()));
    if (!p) return;
    const pct = Math.round(p.percent);
    set('runPct', `${pct}%`);
    set('runPhase', run.phaseText);
    set('mAttempt', p.attempt);
    set('mIter', fmtNumber(p.iterations));
    set('mScore', p.bestScore !== null ? fmtNumber(p.bestScore) : '-');
    set('mUnplaced', p.unplaced !== null ? p.unplaced : '-');
    const bar = $('#runProgress', el);
    if (bar) {
      bar.setAttribute('aria-valuenow', pct);
      bar.firstElementChild.style.width = `${pct}%`;
    }
  };
  const timer = setInterval(() => {
    if (isBusy()) updateLive();
  }, 100);

  const unsub = subscribe((change) => {
    if (change === 'progress') updateLive();
    else if (change === 'run' || change === 'dataset') draw();
  });

  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b || b.disabled) return;
    const act = b.dataset.act;
    if (act === 'start') startRun({ timeLimitMs: limitMs() });
    if (act === 'retry') {
      toast('จัดตารางใหม่ด้วยชุดสุ่มใหม่', 'info');
      startRun({ timeLimitMs: limitMs(), newSeed: true });
    }
    if (act === 'cancel') cancelRun();
    if (act === 'view') location.hash = '#/result';
  });
  el.addEventListener('change', (e) => {
    if (e.target.id === 'timeLimit') timeChoice = e.target.value;
  });

  return () => {
    clearInterval(timer);
    unsub();
  };
}
