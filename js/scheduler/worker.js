// Web Worker: รันการจัดตารางแยกจากหน้าเว็บ เพื่อไม่ให้หน้าจอค้าง และยกเลิกได้ทันที
import { solve } from './solver.js';

self.onmessage = (event) => {
  const { type, dataset, options } = event.data || {};
  if (type !== 'solve') return;
  try {
    const out = solve(dataset, {
      ...options,
      onProgress: (p) => self.postMessage({ type: 'progress', progress: p }),
    });
    if (!out.ok) self.postMessage({ type: 'error', errors: out.errors });
    else self.postMessage({ type: 'done', result: out.result });
  } catch (err) {
    self.postMessage({ type: 'error', errors: [`เกิดข้อผิดพลาดภายในตัวจัดตาราง: ${err && err.message ? err.message : err}`] });
  }
};
