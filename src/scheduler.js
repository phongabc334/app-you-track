// Hẹn giờ đổi trạng thái task. Thuần JS, không phụ thuộc Electron để dễ kiểm thử.
// Mỗi mục: { id, taskId, key, summary, project, state, at, created, status: pending|running|done|failed|missed, note?, error?, doneAt? }
const KEEP_MS = 7 * 864e5; // mục đã xong/lỗi giữ 7 ngày để xem lại
const LATE_OK_MS = 24 * 3600e3; // app tắt quá lâu (trễ hơn mức này) thì không tự đổi nữa, đánh dấu "bỏ lỡ"

function createScheduler({ list = [], save = () => {}, run, onChange = () => {}, onFinish = () => {}, now = Date.now } = {}) {
  let all = Array.isArray(list) ? list.filter(s => s && s.id && s.taskId && s.state && s.at) : [], seq = 0, busy = false;
  // đang "running" mà app bị tắt giữa chừng: coi là chưa chạy để thử lại
  all.forEach(s => { if (s.status === 'running') s.status = 'pending'; });
  const prune = () => { all = all.filter(s => s.status === 'pending' || s.status === 'running' || now() - (s.doneAt || s.at) < KEEP_MS); };
  const commit = () => { prune(); save(all); onChange(all); };
  prune();
  return {
    list: () => { prune(); return all; },
    add({ task, at, state }) {
      if (!task?.id || !state) throw new Error('missing');
      if (!(at > now())) throw new Error('past');
      if (all.some(s => s.status === 'pending' && s.taskId === task.id && s.at === at && s.state === state)) throw new Error('duplicate');
      const item = { id: now() + '-' + ++seq, taskId: task.id, key: task.key, summary: task.summary || '', project: task.project || '', state, at, created: now(), status: 'pending' };
      all.push(item);
      all.sort((a, b) => a.at - b.at);
      commit();
      return item;
    },
    /** Sửa mục chưa đổi được (chờ, lỗi, bỏ lỡ): lưu xong thì chờ chạy lại từ đầu. */
    update(id, { task, at, state }) {
      const item = all.find(s => s.id === id);
      if (!item || item.status === 'running' || item.status === 'done') throw new Error('locked');
      if (!task?.id || !state) throw new Error('missing');
      if (!(at > now())) throw new Error('past');
      if (all.some(s => s !== item && s.status === 'pending' && s.taskId === task.id && s.at === at && s.state === state)) throw new Error('duplicate');
      Object.assign(item, { taskId: task.id, key: task.key, summary: task.summary || '', project: task.project || '', state, at, status: 'pending' });
      delete item.error; delete item.note; delete item.late; delete item.doneAt;
      all.sort((a, b) => a.at - b.at);
      commit();
      return item;
    },
    remove(id) {
      const n = all.length;
      all = all.filter(s => s.id !== id || s.status === 'running');
      if (all.length !== n) commit();
    },
    clearFinished() {
      const n = all.length;
      all = all.filter(s => s.status === 'pending' || s.status === 'running');
      if (all.length !== n) commit();
    },
    /** Chạy các mục đến hạn; gọi định kỳ. Trả về các mục vừa xử lý. */
    async tick() {
      if (busy) return [];
      busy = true;
      const finished = [];
      try {
        for (const s of all.filter(x => x.status === 'pending' && x.at <= now()).sort((a, b) => a.at - b.at)) {
          // trong lúc chờ mục trước chạy, mục này có thể đã bị huỷ hoặc dời giờ
          if (!all.includes(s) || s.status !== 'pending' || s.at > now()) continue;
          if (now() - s.at > LATE_OK_MS) { s.status = 'missed'; s.doneAt = now(); finished.push(s); continue; }
          s.status = 'running';
          try {
            const r = await run(s);
            s.status = 'done'; s.note = r?.note || ''; s.late = now() - s.at > 120e3;
          } catch (e) { s.status = 'failed'; s.error = String(e?.message || e).slice(0, 300); }
          s.doneAt = now();
          finished.push(s);
        }
      } finally { busy = false; }
      if (finished.length) { commit(); finished.forEach(onFinish); }
      return finished;
    },
  };
}

module.exports = { createScheduler, KEEP_MS, LATE_OK_MS };
