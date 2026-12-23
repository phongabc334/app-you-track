// Logic quyết định khi nào cần nhắc, theo quy định của Bộ phận Kỹ thuật (xem rules.js).
// Thuần JS, không phụ thuộc Electron để dễ kiểm thử. `memo`: Map key -> thời điểm (ms) sớm nhất được nhắc lại key đó.
const { deadlineOf } = require('./youtrack');
const R = require('./rules');
const I18n = require('./i18n');
const { tr, locale } = I18n;

const item = t => ({ id: t.id, key: t.key, summary: t.summary, url: t.url });
const more = (lines, n, max = 5) => (n > max ? [...lines.slice(0, max), tr('notify.more', n - max)] : lines);
const hhmm = ms => new Date(ms).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
const NEVER = 1e15;
const fmtWork = min => {
  const h = Math.floor(min / 60), m = Math.round(min % 60);
  return h ? tr('time.hours', h) + (m ? ' ' + tr('time.minutes', m) : '') : tr('time.minutes', m);
};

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
            title: tr('notify.preCheckTitle', Math.max(1, Math.round((upcoming - t) / 60e3))),
            body: tr('notify.preCheckBody', hhmm(upcoming)),
            tag: 'no-task', keys: ['no-task-pre'],
          });
        }
      } else if (ready('no-task')) {
        arm('no-task');
        push({
          title: tr('notify.noTaskTitle'),
          body: [tr('notify.noTaskBody'),
            lastCheck && tr('notify.noTaskRecorded', hhmm(lastCheck)),
            tr('notify.noTaskAdvice')].filter(Boolean).join(' '),
          tag: 'no-task', keys: ['no-task'],
        });
      }
    } else if (work.length === 1 && upcoming != null && ready('last-task-' + day)) {
      // Sắp hết việc thì chủ động: nhận việc tiếp theo hoặc báo Trưởng nhóm trước khi đóng việc cuối cùng
      arm('last-task-' + day, NEVER);
      push({
        title: tr('notify.lastTaskTitle'),
        body: tr('notify.lastTaskBody', work[0].key, work[0].summary),
        tag: 'last-task', snoozable: false, items: [item(work[0])],
      });
    }
  }

  // 2. Nhắc hạn (đếm theo giờ làm việc): sắp đến hạn = còn dưới N giờ làm việc, nhắc một lần;
  //    quá hạn = nhắc ngay, sau đó nhắc lại lúc 8h15 mỗi ngày làm việc
  if (cfg.notifyDue) {
    const hits = [], last = [];
    const lastMin = cfg.notifyLastCall !== false ? Number(cfg.lastCallMinutes) || 30 : 0; // nhắc lần cuối trước hạn (phút làm việc)
    for (const task of tasks) {
      if (task.due == null || task.resolved) continue;
      const dl = deadlineOf(task.due);
      if (dl <= t) {
        const k = `due-${task.key}-over-${task.due}`;
        if (!ready(k)) continue;
        memo.set(k, R.nextWorkStart(t));
        hits.push({ task, over: true, text: tr('notify.overdueBy', fmtWork(R.workMinutesBetween(dl, t))), left: dl - t, k });
      } else {
        const left = R.workMinutesBetween(t, dl);
        if (left < lastMin) { // sắp hết hạn: nhắc lần cuối một lần (và bỏ luôn lần "sắp đến hạn" nếu chưa báo, khỏi báo hai lần liền)
          const k = `due-${task.key}-last-${task.due}`;
          if (!ready(k)) continue;
          memo.set(k, NEVER); memo.set(`due-${task.key}-soon-${task.due}`, NEVER);
          last.push({ task, text: tr('notify.timeLeft', fmtWork(left)), left: dl - t, k });
          continue;
        }
        const k = `due-${task.key}-soon-${task.due}`;
        if (left >= cfg.warnWorkHours * 60 || !ready(k)) continue;
        memo.set(k, NEVER);
        hits.push({ task, over: false, text: tr('notify.timeLeft', fmtWork(left)), left: dl - t, k });
      }
    }
    if (last.length) {
      last.sort((a, b) => a.left - b.left);
      push({
        title: tr('notify.lastCallTitle', last.length, lastMin),
        body: more(last.map(h => `${h.task.key}: ${h.task.summary} (${h.text})`), last.length).join('\n') + '\n' + tr('notify.dueAdvice'),
        tag: 'due-last', snoozable: false, keys: last.map(h => h.k), items: last.slice(0, 5).map(h => item(h.task)),
      });
    }
    if (hits.length) {
      hits.sort((a, b) => a.left - b.left);
      const over = hits.filter(h => h.over).length;
      push({
        title: over ? tr('notify.overdueTitle', over) + (hits.length > over ? tr('notify.overdueTitleSoon', hits.length - over) : '') : tr('notify.dueSoonTitle', hits.length),
        body: more(hits.map(h => `${h.task.key}: ${h.task.summary} (${h.text})`), hits.length).join('\n') +
          '\n' + tr('notify.dueAdvice'),
        tag: 'due', keys: hits.map(h => h.k), items: hits.slice(0, 5).map(h => item(h.task)),
      });
    }
  }

  // 3. Việc thiếu Loại việc / Hạn / Estimation -> không được tính KI (nhắc một lần mỗi ngày)
  const incomplete = tasks.map(x => ({ x, miss: R.missingKI(x) })).filter(m => m.miss.length);
  if (cfg.notifyIncomplete !== false && incomplete.length && ready('incomplete-' + day)) {
    arm('incomplete-' + day, NEVER);
    push({
      title: tr('notify.incompleteTitle', incomplete.length),
      body: more(incomplete.map(m => m.x.key + ': ' + tr('notify.missing', m.miss.map(n => I18n.field(n)).join(', '))), incomplete.length).join('\n'),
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
        title: tr('notify.staleTitle', hits.length),
        body: more(hits.map(h => `${h.task.key}: ${h.task.summary} (${tr('notify.staleDays', Math.floor(h.idle / 864e5))})`), hits.length).join('\n'),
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
        title: tr('notify.morningTitle', work.length),
        body: tr('notify.morningBody', overdue.length, today.length) +
          (hot.length ? '\n' + more(hot.map(x => `${x.key}: ${x.summary}`), hot.length).join('\n') : ''),
        tag: 'morning', snoozable: false, items: hot.slice(0, 5).map(item),
      });
    }
    if (t >= R.atTime(t, cfg.summaryTime) && ready(ek)) {
      arm(ek, NEVER);
      const stale = tasks.filter(x => x.updated < R.dayStart(t));
      push({
        title: tr('notify.eveningTitle'),
        body: tr('notify.eveningBody', tasks.length, hot.length, stale.length) +
          (hot.length ? '\n' + more(hot.map(x => `${x.key}: ${x.summary}`), hot.length).join('\n') : ''),
        tag: 'evening', snoozable: false, items: hot.slice(0, 5).map(item),
      });
    }
  }

  return out;
}

const dt = ms => new Date(ms).toLocaleString(locale(), { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });
const estText = m => (m == null ? '' : Math.floor(m / 60) + 'h' + (m % 60 ? ' ' + (m % 60) + 'm' : ''));
const metaOf = t => ({ state: t.state, due: t.due ?? null, reopen: t.reopen || 0 });

/**
 * Phát hiện sự kiện mới so với lần kiểm tra trước (`seen`; null = lần đầu → chỉ lập mốc, không báo):
 *  - bug mới được giao (Tester log bug), việc mới được giao
 *  - việc bị mở lại (Reopened / tăng "Số lần mở lại")
 *  - hạn bị đổi, comment mới, được @mention
 * Việc do chính mình tạo ra thì không báo.
 */
function diffEvents({ tasks, mentions, testing, watched, departed, carry = [], seen, me, cfg = {} }) {
  const on = k => cfg[k] !== false;
  const next = {
    assigned: tasks.map(t => t.key),
    mentions: mentions ? mentions.map(t => t.key) : seen?.mentions || [],
    comments: watched ? {} : { ...(seen?.comments || {}) }, // chưa lấy được việc theo dõi thì giữ mốc comment cũ
    meta: {},
    // việc mình báo cáo hoặc là QA phụ trách (không giao cho mình): theo dõi đổi trạng thái; chưa lấy được thì giữ mốc cũ
    watch: watched ? Object.fromEntries(watched.map(t => [t.key, { state: t.state }])) : seen?.watch,
    testing: testing ? testing.map(t => t.key) : seen?.testing, // việc đang ở Testing mà mình là QA phụ trách
  };
  for (const t of tasks) { if (t.lastComment) next.comments[t.key] = t.lastComment.at; next.meta[t.key] = metaOf(t); }
  for (const t of watched || []) next.comments[t.key] = t.lastComment?.at ?? 0; // 0 = đã biết là chưa có comment (khác với "chưa có mốc")
  // việc vừa rời danh sách mà chưa tra cứu được trạng thái cuối: giữ mốc để lượt sau thử lại
  for (const k of carry) {
    if (seen?.assigned?.includes(k)) next.assigned.push(k);
    if (seen?.meta?.[k]) next.meta[k] = seen.meta[k];
    if (seen?.watch?.[k]) (next.watch ||= {})[k] = seen.watch[k];
  }
  if (!seen) return { alerts: [], seen: next };

  const alerts = [];
  const mk = (title, list, tag, fmt, extra = '') => list.length && alerts.push({
    title, tag, event: true, snoozable: false, keys: [], items: list.slice(0, 5).map(item),
    body: more(list.map(fmt), list.length).join('\n') + extra,
  });
  const by = t => (t.reporter ? ' · ' + tr('notify.by', t.reporter) : '');

  const fresh = tasks.filter(t => !seen.assigned.includes(t.key));
  const reopenedNew = fresh.filter(t => String(t.state).toLowerCase() === 'reopened');
  const bugs = fresh.filter(t => !reopenedNew.includes(t) && String(t.type).toLowerCase() === 'bug');
  const others = fresh.filter(t => !reopenedNew.includes(t) && !bugs.includes(t));

  if (on('notifyBug')) {
    const serious = bugs.some(t => /nghiêm trọng|cao|critical|high/i.test(t.severity));
    mk(`${serious ? '🔴 ' : '🐞 '}${bugs.length === 1 ? tr('notify.bugOne') : tr('notify.bugMany', bugs.length)}`, bugs, 'bug',
      t => `${t.key}: ${t.summary} (${[t.severity && tr('notify.severity', t.severity), t.env && tr('notify.env', t.env)].filter(Boolean).join(' · ') || tr('notify.noSeverity')}${by(t)})`,
      '\n' + tr('notify.bugAdvice'));
  }
  if (on('notifyNewTask')) {
    mk(others.length === 1 ? tr('notify.newOne') : tr('notify.newMany', others.length), others, 'assigned',
      t => `${t.key}: ${t.summary} (${[t.type, t.due != null ? tr('common.dueAt', dt(deadlineOf(t.due))) : tr('notify.noDue'), t.estMin != null && 'Est ' + estText(t.estMin)].filter(Boolean).join(' · ')}${by(t)})`);
  }

  // Việc bị mở lại: đã nằm trong danh sách và đổi sang Reopened / tăng số lần mở lại; hoặc đã đóng rồi quay lại với state Reopened
  if (on('notifyReopen')) {
    const re = [...reopenedNew, ...tasks.filter(t => {
      const m = seen.meta?.[t.key];
      return m && ((String(t.state).toLowerCase() === 'reopened' && String(m.state).toLowerCase() !== 'reopened') || (t.reopen || 0) > (m.reopen || 0));
    })];
    mk(tr('notify.reopenTitle'), [...new Set(re)], 'reopened', t => `${t.key}: ${t.summary} (${tr('notify.reopenCount', t.reopen || 1)}${by(t)})`,
      '\n' + tr('notify.reopenAdvice'));
  }

  const freshKeys = new Set(fresh.map(t => t.key));

  // Trạng thái việc của mình bị đổi (vd sang Testing, On Hold…); Reopened đã có thông báo riêng ở trên
  if (on('notifyState')) {
    const isRe = s => String(s).toLowerCase() === 'reopened';
    const okState = s => !(cfg.notifyStateList || []).length || cfg.notifyStateList.some(x => String(x).toLowerCase() === String(s).toLowerCase());
    const stateOf = t => seen.meta?.[t.key]?.state;
    const ch = tasks.filter(t => { const o = stateOf(t); return o != null && !freshKeys.has(t.key) && o !== t.state && !isRe(t.state) && okState(t.state) && on('notifyStateMine') && t.updaterLogin !== me; });
    // việc rời khỏi danh sách đang mở (đã Closed/Cancelled…) cũng báo trạng thái cuối
    const gone = (departed || []).filter(t => { const o = stateOf(t); return o != null && o !== t.state && t.resolved && okState(t.state) && on('notifyStateMine') && t.updaterLogin !== me; });
    mk(tr('notify.stateTitle'), [...ch, ...gone], 'statechange', t => `${t.key}: ${t.summary} (${stateOf(t)} → ${t.state}${t.updater ? ' · ' + tr('notify.by', t.updater) : ''})`);
  }
  // việc vừa sang Testing mà mình là QA: chỉ báo "cần test", không báo thêm "đổi trạng thái" cho cùng sự kiện
  const newlyTesting = on('notifyTesting') && testing && seen.testing ? testing.filter(t => !seen.testing.includes(t.key)) : [];
  const testingKeys = new Set(newlyTesting.map(t => t.key));
  // Việc mình báo cáo / là QA phụ trách bị người khác đổi trạng thái (kể cả khi đã Closed)
  if (on('notifyState') && seen.watch) {
    const wst = t => seen.watch[t.key]?.state;
    const okState = s => !(cfg.notifyStateList || []).length || cfg.notifyStateList.some(x => String(x).toLowerCase() === String(s).toLowerCase());
    const role = t => (on('notifyStateReporter') && t.reporterLogin === me) || (on('notifyStateQA') && (t.qaLogins || []).includes(me));
    const bySomeoneElse = t => !t.updaterLogin || t.updaterLogin !== me;
    const wch = (watched || []).filter(t => wst(t) != null && wst(t) !== t.state && bySomeoneElse(t) && okState(t.state) && role(t) && !testingKeys.has(t.key));
    const wgone = (departed || []).filter(t => wst(t) != null && wst(t) !== t.state && t.resolved && bySomeoneElse(t) && okState(t.state) && role(t) && !tasks.some(x => x.key === t.key));
    mk(tr('notify.watchTitle'), [...wch, ...wgone], 'watchstate', t => `${t.key}: ${t.summary} (${wst(t)} → ${t.state}${t.updater ? ' · ' + tr('notify.by', t.updater) : ''})`);
  }
  // Việc vừa chuyển sang Testing và mình là QA phụ trách → cần test
  if (newlyTesting.length) {
    mk(tr('notify.testingTitle'), newlyTesting, 'testing', t => `${t.key}: ${t.summary}${t.assignee ? ' (' + tr('notify.doneBy', t.assignee) + ')' : ''}`, '\n' + tr('notify.testingAdvice'));
  }
  if (on('notifyDueChange')) {
    const ch = tasks.filter(t => { const m = seen.meta?.[t.key]; return m && !freshKeys.has(t.key) && (m.due ?? null) !== (t.due ?? null) && t.updaterLogin !== me; });
    mk(tr('notify.dueChangeTitle'), ch, 'duechange', t => {
      const o = seen.meta[t.key].due;
      return `${t.key}: ${t.summary} (${o != null ? dt(deadlineOf(o)) : tr('notify.noDue')} → ${t.due != null ? dt(deadlineOf(t.due)) : tr('notify.dueRemoved')})`;
    });
  }

  if (on('notifyComment')) {
    const commented = tasks.filter(t => !freshKeys.has(t.key) && t.lastComment && t.lastComment.login !== me &&
      t.lastComment.at > (seen.comments[t.key] ?? 0));
    mk(tr('notify.commentTitle'), commented, 'comment', t => `${t.key}: ${t.summary} (${tr('notify.by', t.lastComment.login)})`);
    // việc mình báo cáo / là QA phụ trách (không giao cho mình): có mốc rồi mới báo, lần đầu chỉ lập mốc
    const wrole = t => (on('notifyCommentReporter') && t.reporterLogin === me) || (on('notifyCommentQA') && (t.qaLogins || []).includes(me));
    const wcom = (watched || []).filter(t => wrole(t) && t.lastComment && t.lastComment.login !== me &&
      seen.comments[t.key] !== undefined && t.lastComment.at > seen.comments[t.key]);
    mk(tr('notify.watchCommentTitle'), wcom, 'watchcomment', t => `${t.key}: ${t.summary} (${tr('notify.by', t.lastComment.login)})`);
    if (mentions) {
      const ment = mentions.filter(t => !seen.mentions.includes(t.key) && !freshKeys.has(t.key));
      mk(tr('notify.mentionTitle'), ment, 'mention', t => `${t.key}: ${t.summary}`);
    }
  }
  return { alerts, seen: next };
}

const { atTime, ymd } = R;
module.exports = { evaluate, diffEvents, atTime, ymd };
