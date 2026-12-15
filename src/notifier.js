// Logic quyết định khi nào cần nhắc, theo quy định của Bộ phận Kỹ thuật (xem rules.js).
// Thuần JS, không phụ thuộc Electron để dễ kiểm thử. `memo`: Map key -> thời điểm (ms) sớm nhất được nhắc lại key đó.
const { deadlineOf } = require('./youtrack');
const R = require('./rules');

const item = t => ({ id: t.id, key: t.key, summary: t.summary, url: t.url });
const more = (lines, n, max = 5) => (n > max ? [...lines.slice(0, max), `… và ${n - max} task khác`] : lines);
const hhmm = ms => new Date(ms).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
const NEVER = 1e15;

function evaluate({ cfg, tasks, memo, now = new Date() }) {
  const out = [];
  const t = now.getTime();
  // Chỉ nhắc trong giờ làm việc (T2–T6, 8h15–12h00, 13h15–17h30) và khi không nghỉ phép đã báo
  if (!R.inWorkTime(t) || R.onLeave(cfg, t)) return out;
  const cool = cfg.remindMinutes * 60e3;
  const ready = k => t >= (memo.get(k) || 0);
  const arm = (k, ms = cool) => memo.set(k, t + ms);
  const push = a => out.push({ snoozable: true, items: [], keys: [], ...a });
  const day = R.ymd(t), endToday = R.atTime(t, '17:30');
  const work = tasks.filter(x => R.countsAsWork(x, cfg)); // việc được hệ thống tính là "đang có việc"

  // 1. "Không có việc": hệ thống kiểm tra lúc 9h00 và 14h00, không có việc hợp lệ -> bị ghi nhận
  const checks = String(cfg.checkTimes || '').split(',').map(s => s.trim()).filter(Boolean).map(h => R.atTime(t, h));
  const upcoming = checks.filter(c => c >= t && c - t <= cfg.preCheckMinutes * 60e3).sort((a, b) => a - b)[0];
  const lastCheck = checks.filter(c => c <= t).sort((a, b) => b - a)[0];
  if (cfg.notifyNoTask) {
    if (work.length === 0) {
      if (upcoming != null) {
        if (ready('no-task-pre')) {
          arm('no-task-pre', 10 * 60e3);
          push({
            title: `${Math.max(1, Math.round((upcoming - t) / 60e3))} phút nữa hệ thống kiểm tra — bạn chưa có việc`,
            body: `Lúc ${hhmm(upcoming)} nếu không có việc nào chưa đóng giao cho bạn (Task, Feature, User Story, Bug; không tính On Hold) ` +
              'bạn sẽ bị ghi nhận "Không có việc". Hãy tạo việc mới hoặc báo Trưởng nhóm ngay.',
            tag: 'no-task', keys: ['no-task-pre'],
          });
        }
      } else if (ready('no-task')) {
        arm('no-task');
        push({
          title: 'Bạn chưa có việc nào đang làm',
          body: 'Không có việc nào hợp lệ (chưa đóng, không On Hold) giao cho bạn.' +
            (lastCheck ? ` Lần kiểm tra lúc ${hhmm(lastCheck)} bạn có thể đã bị ghi nhận "Không có việc".` : '') +
            ' Hãy tạo việc mới hoặc báo Trưởng nhóm để tránh bị ghi nhận ở lần sau.',
          tag: 'no-task', keys: ['no-task'],
        });
      }
    } else if (work.length === 1 && upcoming != null && ready('last-task-' + day)) {
      // Sắp hết việc thì chủ động: nhận việc tiếp theo hoặc báo Trưởng nhóm trước khi đóng việc cuối cùng
      arm('last-task-' + day, NEVER);
      push({
        title: 'Bạn chỉ còn 1 việc đang làm',
        body: `Còn ${work[0].key}: ${work[0].summary}. Trước khi đóng việc cuối cùng, hãy nhận việc tiếp theo trong sprint hoặc báo Trưởng nhóm kéo thêm việc từ backlog.`,
        tag: 'last-task', snoozable: false, items: [item(work[0])],
      });
    }
  }

  // 2. Nhắc hạn (đếm theo giờ làm việc): sắp đến hạn = còn dưới N giờ làm việc, nhắc một lần;
  //    quá hạn = nhắc ngay, sau đó nhắc lại lúc 8h15 mỗi ngày làm việc
  if (cfg.notifyDue) {
    const hits = [];
    for (const task of tasks) {
      if (task.due == null || task.resolved) continue;
      const dl = deadlineOf(task.due);
      if (dl <= t) {
        const k = `due-${task.key}-over-${task.due}`;
        if (!ready(k)) continue;
        memo.set(k, R.nextWorkStart(t));
        hits.push({ task, over: true, text: `quá hạn ${R.fmtWork(R.workMinutesBetween(dl, t)) || ''}`.trim(), left: dl - t, k });
      } else {
        const left = R.workMinutesBetween(t, dl);
        const k = `due-${task.key}-soon-${task.due}`;
        if (left >= cfg.warnWorkHours * 60 || !ready(k)) continue;
        memo.set(k, NEVER);
        hits.push({ task, over: false, text: `còn ${R.fmtWork(left)} làm việc`, left: dl - t, k });
      }
    }
    if (hits.length) {
      hits.sort((a, b) => a.left - b.left);
      const over = hits.filter(h => h.over).length;
      push({
        title: over ? `${over} việc đã quá hạn${hits.length > over ? `, ${hits.length - over} sắp đến hạn` : ''}` : `${hits.length} việc sắp đến hạn`,
        body: more(hits.map(h => `${h.task.key}: ${h.task.summary} (${h.text})`), hits.length).join('\n') +
          '\nLàm xong là đóng ngay trên hệ thống — giờ đóng là giờ hoàn thành dùng để chấm đúng hạn.',
        tag: 'due', keys: hits.map(h => h.k), items: hits.slice(0, 5).map(h => item(h.task)),
      });
    }
  }

  // 3. Việc thiếu Loại việc / Hạn / Estimation -> không được tính KI (nhắc một lần mỗi ngày)
  const incomplete = tasks.map(x => ({ x, miss: R.missingKI(x) })).filter(m => m.miss.length);
  if (cfg.notifyIncomplete !== false && incomplete.length && ready('incomplete-' + day)) {
    arm('incomplete-' + day, NEVER);
    push({
      title: `${incomplete.length} việc thiếu trường bắt buộc nên không được tính KI`,
      body: more(incomplete.map(m => `${m.x.key}: thiếu ${m.miss.join(', ')}`), incomplete.length).join('\n'),
      tag: 'incomplete', snoozable: false, items: incomplete.slice(0, 5).map(m => item(m.x)),
    });
  }

  // 4. Việc đang làm nhưng lâu không cập nhật (tùy chọn)
  if (cfg.notifyStale) {
    const states = R.csv(cfg.inProgressStates);
    const hits = [];
    for (const task of tasks) {
      if (!states.includes(String(task.state).toLowerCase())) continue;
      const idle = t - task.updated, k = 'stale-' + task.key;
      if (idle < cfg.staleDays * 864e5 || !ready(k)) continue;
      arm(k, 12 * 3600e3);
      hits.push({ task, idle, k });
    }
    if (hits.length) {
      push({
        title: `${hits.length} việc đang làm nhưng chưa cập nhật`,
        body: more(hits.map(h => `${h.task.key}: ${h.task.summary} (${Math.floor(h.idle / 864e5)} ngày chưa cập nhật)`), hits.length).join('\n'),
        tag: 'stale', keys: hits.map(h => h.k), items: hits.slice(0, 5).map(h => item(h.task)),
      });
    }
  }

  // 5. Tóm tắt đầu ngày / cuối ngày (mỗi ngày một lần)
  if (cfg.notifyBriefing && tasks.length) {
    const overdue = tasks.filter(x => x.due != null && deadlineOf(x.due) < t);
    const today = tasks.filter(x => x.due != null && deadlineOf(x.due) >= t && deadlineOf(x.due) <= endToday);
    const hot = [...overdue, ...today];
    const mk = 'morning-' + day, ek = 'evening-' + day;
    if (ready(mk)) {
      arm(mk, NEVER);
      push({
        title: `Hôm nay bạn có ${work.length} việc đang làm`,
        body: `Quá hạn: ${overdue.length} · Đến hạn hôm nay: ${today.length}` +
          (hot.length ? '\n' + more(hot.map(x => `${x.key}: ${x.summary}`), hot.length).join('\n') : ''),
        tag: 'morning', snoozable: false, items: hot.slice(0, 5).map(item),
      });
    }
    if (t >= R.atTime(t, cfg.summaryTime) && ready(ek)) {
      arm(ek, NEVER);
      const stale = tasks.filter(x => x.updated < R.dayStart(t));
      push({
        title: 'Tổng kết cuối ngày',
        body: `Còn ${tasks.length} việc chưa đóng · ${hot.length} quá hạn/đến hạn hôm nay · ${stale.length} chưa cập nhật hôm nay. ` +
          'Việc đã xong hãy đóng ngay; trễ vì lý do khách quan thì báo PM/Trưởng nhóm.' +
          (hot.length ? '\n' + more(hot.map(x => `${x.key}: ${x.summary}`), hot.length).join('\n') : ''),
        tag: 'evening', snoozable: false, items: hot.slice(0, 5).map(item),
      });
    }
  }

  return out;
}

const dt = ms => new Date(ms).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });
const estText = m => (m == null ? '' : Math.floor(m / 60) + 'h' + (m % 60 ? ' ' + (m % 60) + 'm' : ''));
const metaOf = t => ({ state: t.state, due: t.due ?? null, reopen: t.reopen || 0 });

/**
 * Phát hiện sự kiện mới so với lần kiểm tra trước (`seen`; null = lần đầu → chỉ lập mốc, không báo):
 *  - bug mới được giao (Tester log bug), việc mới được giao
 *  - việc bị mở lại (Reopened / tăng "Số lần mở lại")
 *  - hạn bị đổi, comment mới, được @mention
 * Việc do chính mình tạo ra thì không báo.
 */
function diffEvents({ tasks, mentions, seen, me, cfg = {} }) {
  const on = k => cfg[k] !== false;
  const next = {
    assigned: tasks.map(t => t.key),
    mentions: mentions ? mentions.map(t => t.key) : seen?.mentions || [],
    comments: {},
    meta: {},
  };
  for (const t of tasks) { if (t.lastComment) next.comments[t.key] = t.lastComment.at; next.meta[t.key] = metaOf(t); }
  if (!seen) return { alerts: [], seen: next };

  const alerts = [];
  const mk = (title, list, tag, fmt, extra = '') => list.length && alerts.push({
    title, tag, snoozable: false, keys: [], items: list.slice(0, 5).map(item),
    body: more(list.map(fmt), list.length).join('\n') + extra,
  });
  const by = t => (t.reporter ? ' · bởi ' + t.reporter : '');

  const fresh = tasks.filter(t => !seen.assigned.includes(t.key));
  const reopenedNew = fresh.filter(t => String(t.state).toLowerCase() === 'reopened');
  const bugs = fresh.filter(t => !reopenedNew.includes(t) && String(t.type).toLowerCase() === 'bug');
  const others = fresh.filter(t => !reopenedNew.includes(t) && !bugs.includes(t));

  if (on('notifyBug')) {
    const serious = bugs.some(t => /nghiêm trọng|cao|critical|high/i.test(t.severity));
    mk(`${serious ? '🔴 ' : '🐞 '}${bugs.length === 1 ? 'Có bug mới được giao cho bạn' : 'Có ' + bugs.length + ' bug mới được giao cho bạn'}`, bugs, 'bug',
      t => `${t.key}: ${t.summary} (${[t.severity && 'Mức độ: ' + t.severity, t.env && 'Môi trường: ' + t.env].filter(Boolean).join(' · ') || 'chưa có mức độ'}${by(t)})`,
      '\nSửa xong thì chuyển Testing để QA kiểm tra.');
  }
  if (on('notifyNewTask')) {
    mk(others.length === 1 ? 'Bạn vừa được giao việc mới' : `Bạn vừa được giao ${others.length} việc mới`, others, 'assigned',
      t => `${t.key}: ${t.summary} (${[t.type, t.due != null ? 'hạn ' + dt(deadlineOf(t.due)) : 'chưa có hạn', t.estMin != null && 'Est ' + estText(t.estMin)].filter(Boolean).join(' · ')}${by(t)})`);
  }

  // Việc bị mở lại: đã nằm trong danh sách và đổi sang Reopened / tăng số lần mở lại; hoặc đã đóng rồi quay lại với state Reopened
  if (on('notifyReopen')) {
    const re = [...reopenedNew, ...tasks.filter(t => {
      const m = seen.meta?.[t.key];
      return m && ((String(t.state).toLowerCase() === 'reopened' && String(m.state).toLowerCase() !== 'reopened') || (t.reopen || 0) > (m.reopen || 0));
    })];
    mk('Việc của bạn bị mở lại (Reopened)', [...new Set(re)], 'reopened', t => `${t.key}: ${t.summary} (đã mở lại ${t.reopen || 1} lần${by(t)})`,
      '\nMở lại do lỗi của người làm bị trừ điểm KI — xem comment để biết cần sửa gì.');
  }

  const freshKeys = new Set(fresh.map(t => t.key));
  if (on('notifyDueChange')) {
    const ch = tasks.filter(t => { const m = seen.meta?.[t.key]; return m && !freshKeys.has(t.key) && (m.due ?? null) !== (t.due ?? null); });
    mk('Hạn của việc bị thay đổi', ch, 'duechange', t => {
      const o = seen.meta[t.key].due;
      return `${t.key}: ${t.summary} (${o != null ? dt(deadlineOf(o)) : 'chưa có hạn'} → ${t.due != null ? dt(deadlineOf(t.due)) : 'xóa hạn'})`;
    });
  }

  if (on('notifyComment')) {
    const commented = tasks.filter(t => !freshKeys.has(t.key) && t.lastComment && t.lastComment.login !== me &&
      t.lastComment.at > (seen.comments[t.key] ?? 0));
    mk('Có comment mới trong việc của bạn', commented, 'comment', t => `${t.key}: ${t.summary} (bởi ${t.lastComment.login})`);
    if (mentions) {
      const ment = mentions.filter(t => !seen.mentions.includes(t.key) && !freshKeys.has(t.key));
      mk('Bạn được nhắc đến trong việc', ment, 'mention', t => `${t.key}: ${t.summary}`);
    }
  }
  return { alerts, seen: next };
}

const { atTime, ymd } = R;
module.exports = { evaluate, diffEvents, atTime, ymd };
