// Quy định của Bộ phận Kỹ thuật (theo "Hướng dẫn sử dụng YouTrack", cập nhật 14/12/2026).
// File dùng chung cho main process (require) và giao diện (thẻ <script>), nên không phụ thuộc Electron/DOM.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Rules = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  // Giờ làm việc: T2–T6, 8h15–12h00 và 13h15–17h30
  const SESSIONS = [[8 * 60 + 15, 12 * 60], [13 * 60 + 15, 17 * 60 + 30]];
  const MAX_ESTIMATE_MIN = 6 * 60; // mỗi việc tối đa 6 giờ
  const DEFAULT_DUE_TIME = '17:30'; // chỉ chọn ngày thì hệ thống lấy 17h30
  const PARENT_LINK = /subtask|parent/i;

  const csv = s => String(s || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
  const isWorkDay = d => d.getDay() >= 1 && d.getDay() <= 5;
  const minOfDay = d => d.getHours() * 60 + d.getMinutes();
  const dayStart = ms => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const atTime = (ms, hhmm) => { const [h, m] = String(hhmm).split(':').map(Number); return dayStart(ms) + ((h || 0) * 60 + (m || 0)) * 60e3; };
  const ymd = ms => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

  // Thời điểm có nằm trong giờ làm việc không (cả hạn lẫn thời điểm nhắc)
  function inWorkTime(ms) {
    const d = new Date(ms);
    return isWorkDay(d) && SESSIONS.some(([a, b]) => minOfDay(d) >= a && minOfDay(d) <= b);
  }

  // Số phút LÀM VIỆC giữa hai mốc (bỏ cuối tuần, nghỉ trưa, ngoài giờ)
  function workMinutesBetween(fromMs, toMs) {
    if (toMs <= fromMs) return 0;
    let total = 0;
    for (let day = dayStart(fromMs); day < toMs; day = dayStart(day + 36e5 * 30)) {
      if (!isWorkDay(new Date(day))) continue;
      for (const [a, b] of SESSIONS) {
        const s = Math.max(fromMs, day + a * 60e3), e = Math.min(toMs, day + b * 60e3);
        if (e > s) total += (e - s) / 60e3;
      }
    }
    return total;
  }

  // Cộng số phút LÀM VIỆC vào một mốc (bỏ cuối tuần, nghỉ trưa, ngoài giờ); làm tròn lên phút
  function addWorkMinutes(fromMs, min) {
    const from = Math.ceil(fromMs / 60e3) * 60e3;
    let left = min * 60e3;
    for (let day = dayStart(from), i = 0; i < 366; day = dayStart(day + 36e5 * 30), i++) {
      if (!isWorkDay(new Date(day))) continue;
      for (const [a, b] of SESSIONS) {
        const s = Math.max(from, day + a * 60e3), e = day + b * 60e3;
        if (e <= s) continue;
        if (left <= e - s) return Math.ceil((s + left) / 60e3) * 60e3;
        left -= e - s;
      }
    }
    return null;
  }

  // 8h15 của ngày làm việc kế tiếp (dùng để nhắc lại việc quá hạn)
  function nextWorkStart(ms) {
    for (let day = dayStart(ms), i = 0; i < 10; day = dayStart(day + 36e5 * 30), i++) {
      const t = day + SESSIONS[0][0] * 60e3;
      if (isWorkDay(new Date(day)) && t > ms) return t;
    }
    return ms + 864e5;
  }

  // "2h", "1h 30m", "90m", "1d" (1d = 8h, 1w = 5d) -> phút; NaN nếu sai định dạng
  function parseEstimateMin(str) {
    const s = String(str || '').toLowerCase().trim();
    const re = /(\d+(?:[.,]\d+)?)\s*([wdhm])/g;
    if (!s || s.replace(re, '').trim()) return NaN;
    const unit = { w: 5 * 8 * 60, d: 8 * 60, h: 60, m: 1 };
    let total = 0;
    for (const m of s.matchAll(re)) total += parseFloat(m[1].replace(',', '.')) * unit[m[2]];
    return total;
  }

  // Đang nghỉ phép (đã báo Trưởng nhóm)? cfg.leave = [{from:'YYYY-MM-DD', to:'YYYY-MM-DD'}]
  const onLeave = (cfg, ms = Date.now()) => (cfg.leave || []).some(r => r.from <= ymd(ms) && ymd(ms) <= (r.to || r.from));

  const typeOf = t => String(t.type || '').toLowerCase();
  // Việc tính là "đang có việc" khi hệ thống kiểm tra 9h00/14h00: Task, Feature, User Story, Bug, chưa đóng, không On Hold
  const countsAsWork = (t, cfg) =>
    !t.resolved && csv(cfg.kiTypes).includes(typeOf(t)) && !csv(cfg.holdStates).includes(String(t.state).toLowerCase());

  // Việc tính KI (Task/Feature/User Story) mà thiếu trường bắt buộc -> không được tính KI. Việc cha đã có việc con thì không tính KI.
  function missingKI(t) {
    if (t.resolved || t.hasChildren) return [];
    const ty = typeOf(t);
    if (ty === 'bug') return [];
    const miss = [];
    if (!ty) miss.push('Loại việc');
    else if (!['task', 'feature', 'user story'].includes(ty)) return [];
    if (t.due == null) miss.push('Hạn');
    if (t.estMin == null && ty !== 'feature') miss.push('Estimation'); // Feature chia thành task con, không cần ước lượng
    return miss;
  }

  // Lần kiểm tra "Không có việc" kế tiếp của hệ thống
  function nextCheck(cfg, ms = Date.now()) {
    const times = String(cfg.checkTimes || '').split(',').map(s => s.trim()).filter(Boolean);
    for (let day = dayStart(ms), i = 0; i < 10; day = dayStart(day + 36e5 * 30), i++) {
      if (!isWorkDay(new Date(day))) continue;
      const c = times.map(h => atTime(day, h)).filter(t => t > ms).sort((a, b) => a - b)[0];
      if (c) return c;
    }
    return null;
  }

  return {
    SESSIONS, MAX_ESTIMATE_MIN, DEFAULT_DUE_TIME, PARENT_LINK, csv, isWorkDay, dayStart, atTime, ymd, inWorkTime,
    workMinutesBetween, addWorkMinutes, nextWorkStart, parseEstimateMin, onLeave, countsAsWork, missingKI, nextCheck,
  };
});
