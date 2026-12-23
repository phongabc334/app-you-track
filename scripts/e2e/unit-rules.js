// Kiểm thử logic quy định (không cần mạng): node scripts/e2e/unit-rules.js
const assert = require('assert');
const R = require('../../src/rules');
require('../../src/i18n').set('vi'); // các câu kiểm tra bên dưới viết bằng tiếng Việt
const { evaluate } = require('../../src/notifier');
const at = (y, mo, d, h, mi) => new Date(y, mo - 1, d, h, mi).getTime(); // 2026-12-14 là Thứ Hai
const MON = d => at(2026, 12, 14 + d, 0, 0);

// giờ làm việc
assert(R.inWorkTime(at(2026, 12, 14, 8, 15)) && R.inWorkTime(at(2026, 12, 14, 17, 30)), 'biên hợp lệ');
assert(!R.inWorkTime(at(2026, 12, 14, 8, 14)) && !R.inWorkTime(at(2026, 12, 14, 12, 30)) && !R.inWorkTime(at(2026, 12, 14, 17, 31)), 'ngoài giờ/nghỉ trưa');
assert(!R.inWorkTime(at(2026, 12, 19, 10, 0)) && !R.inWorkTime(at(2026, 12, 20, 10, 0)), 'cuối tuần');
// tính giờ làm việc: T6 16:30 -> T2 9:15 = 1h (T6) + 1h (T2: 8:15..9:15) = 120
assert.strictEqual(R.workMinutesBetween(at(2026, 12, 18, 16, 30), at(2026, 12, 21, 9, 15)), 120);
assert.strictEqual(R.workMinutesBetween(at(2026, 12, 14, 11, 0), at(2026, 12, 14, 14, 0)), 60 + 45); // qua nghỉ trưa
assert.strictEqual(R.workMinutesBetween(at(2026, 12, 14, 8, 15), at(2026, 12, 14, 17, 30)), 480, "một ngày = 8 giờ");
// cộng giờ làm việc: trong buổi, qua nghỉ trưa, đúng cuối buổi, trước/sau giờ làm, qua cuối tuần
assert.strictEqual(R.addWorkMinutes(at(2026, 12, 14, 9, 0), 120), at(2026, 12, 14, 11, 0));
assert.strictEqual(R.addWorkMinutes(at(2026, 12, 14, 11, 0), 120), at(2026, 12, 14, 14, 15));
assert.strictEqual(R.addWorkMinutes(at(2026, 12, 14, 11, 0), 60), at(2026, 12, 14, 12, 0));
assert.strictEqual(R.addWorkMinutes(at(2026, 12, 14, 12, 30), 60), at(2026, 12, 14, 14, 15));
assert.strictEqual(R.addWorkMinutes(at(2026, 12, 14, 7, 0), 60), at(2026, 12, 14, 9, 15));
assert.strictEqual(R.addWorkMinutes(at(2026, 12, 14, 16, 30), 120), at(2026, 12, 15, 9, 15));
assert.strictEqual(R.addWorkMinutes(at(2026, 12, 18, 16, 30), 120), at(2026, 12, 21, 9, 15));
assert.strictEqual(R.addWorkMinutes(at(2026, 12, 19, 10, 0), 90), at(2026, 12, 21, 9, 45));
assert.strictEqual(R.addWorkMinutes(at(2026, 12, 14, 9, 0) + 20e3, 60), at(2026, 12, 14, 10, 1)); // lẻ giây thì làm tròn lên
// nhắc lại quá hạn: sau T6 17:00 -> T2 8:15
assert.strictEqual(R.nextWorkStart(at(2026, 12, 18, 17, 0)), at(2026, 12, 21, 8, 15));
// estimation
assert.strictEqual(R.parseEstimateMin('2h'), 120); assert.strictEqual(R.parseEstimateMin('1h 30m'), 90);
assert.strictEqual(R.parseEstimateMin('1d'), 480); assert(Number.isNaN(R.parseEstimateMin('abc'))); assert(Number.isNaN(R.parseEstimateMin('2 giờ')));
assert(R.parseEstimateMin('6h') <= R.MAX_ESTIMATE_MIN && R.parseEstimateMin('6h 1m') > R.MAX_ESTIMATE_MIN);
// nghỉ phép
const cfg = { kiTypes: 'Task, Feature, User Story, Bug', holdStates: 'On Hold', checkTimes: '09:00, 14:00', preCheckMinutes: 45, remindMinutes: 120,
  warnWorkHours: 8, notifyNoTask: true, notifyDue: true, notifyBriefing: false, summaryTime: '17:00', notifyStale: false, leave: [{ from: '2026-12-15', to: '2026-12-16' }] };
assert(R.onLeave(cfg, at(2026, 12, 15, 10, 0)) && !R.onLeave(cfg, at(2026, 12, 17, 10, 0)));
// đếm việc hợp lệ
const t = (o) => ({ id: o.key, key: o.key, summary: o.key, url: 'u', type: 'Task', state: 'In Progress', updated: 0, resolved: null, hasChildren: false, ...o });
assert(R.countsAsWork(t({ key: 'A-1' }), cfg));
assert(!R.countsAsWork(t({ key: 'A-2', state: 'On Hold' }), cfg), 'On Hold không tính');
assert(!R.countsAsWork(t({ key: 'A-3', type: 'Epic' }), cfg), 'loại khác không tính');
assert(!R.countsAsWork(t({ key: 'A-4', resolved: 1 }), cfg), 'đã đóng không tính');
assert.deepStrictEqual(R.missingKI(t({ key: 'A-5', due: null, estMin: null })), ['Hạn', 'Estimation']);
assert.deepStrictEqual(R.missingKI(t({ key: 'A-6', type: '', due: 1, estMin: 60 })), ['Loại việc']);
assert.deepStrictEqual(R.missingKI(t({ key: 'A-7', type: 'Feature', due: 1, estMin: null, hasChildren: true })), [], 'việc cha không tính KI');
assert.deepStrictEqual(R.missingKI(t({ key: 'A-8', type: 'Bug', due: null, estMin: null })), [], 'Bug không tính KI');
assert.deepStrictEqual(R.missingKI(t({ key: 'A-9', type: 'Feature', due: 1, estMin: null })), [], 'Feature không cần Estimation');
assert.deepStrictEqual(R.missingKI(t({ key: 'A-10', type: 'Feature', due: null, estMin: null })), ['Hạn'], 'Feature vẫn cần Hạn');
assert.deepStrictEqual(R.missingKI(t({ key: 'A-11', type: 'User Story', due: 1, estMin: null })), ['Estimation'], 'User Story vẫn cần Estimation');
// kiểm tra kế tiếp
assert.strictEqual(R.nextCheck(cfg, at(2026, 12, 14, 10, 0)), at(2026, 12, 14, 14, 0));
assert.strictEqual(R.nextCheck(cfg, at(2026, 12, 18, 15, 0)), at(2026, 12, 21, 9, 0));

// ---- nhắc ----
const run = (now, tasks, c = cfg, memo = new Map()) => ({ out: evaluate({ cfg: c, tasks, memo, now: new Date(now) }), memo });
const tags = o => o.out.map(a => a.tag);
let r = run(at(2026, 12, 14, 8, 20), []); assert.deepStrictEqual(tags(r), ['no-task'], 'trước 9h, chưa có việc -> cảnh báo trước giờ kiểm tra'); console.log('  ✓ trước 9h00:', r.out[0].title);
assert.match(r.out[0].title, /40 phút/);
assert.deepStrictEqual(tags(run(at(2026, 12, 14, 8, 20), [t({ key: 'A-2', state: 'On Hold', due: at(2027, 3, 1, 10, 0), estMin: 60 })])), ['no-task'], 'chỉ có việc On Hold vẫn bị cảnh báo');
assert.deepStrictEqual(tags(run(at(2026, 12, 14, 8, 20), [t({ key: 'A-1', due: null, estMin: 60 })])).filter(x => x === 'no-task'), [], 'có việc thì không cảnh báo');
r = run(at(2026, 12, 14, 10, 30), []); console.log('  ✓ sau 9h00:', r.out[0].body.slice(0, 80)); assert.match(r.out[0].body, /09:00/);
assert.deepStrictEqual(tags(run(at(2026, 12, 14, 12, 30), [])), [], 'nghỉ trưa không nhắc');
assert.deepStrictEqual(tags(run(at(2026, 12, 19, 10, 0), [])), [], 'cuối tuần không nhắc');
assert.deepStrictEqual(tags(run(at(2026, 12, 15, 10, 0), [])), [], 'nghỉ phép không nhắc');
// sắp hết việc
r = run(at(2026, 12, 14, 8, 30), [t({ key: 'A-1', due: Date.UTC(2026, 11, 30), estMin: 60 })]); assert(tags(r).includes('last-task'), 'chỉ còn 1 việc');
// hạn
const due = (d, h, mi) => at(2026, 12, d, h, mi);
r = run(at(2026, 12, 14, 10, 0), [t({ key: 'A-1', due: due(14, 14, 0), estMin: 60 })]); assert(tags(r).includes('due')); console.log('  ✓ sắp đến hạn:', r.out.find(a => a.tag === 'due').body.split('\n')[0]);
assert.match(r.out.find(a => a.tag === 'due').body, /còn 2 giờ 45 phút làm việc/, '10:00→14:00 = 2h(10-12)+0.75h(13:15-14:00)');
assert(!tags(run(at(2026, 12, 14, 10, 0), [t({ key: 'A-1', due: due(16, 17, 30), estMin: 60 })])).includes('due'), 'còn >8h làm việc thì chưa nhắc');
r = run(at(2026, 12, 14, 10, 0), [t({ key: 'A-1', due: due(14, 14, 0), estMin: 60 })]); const again = evaluate({ cfg, tasks: [t({ key: 'A-1', due: due(14, 14, 0), estMin: 60 })], memo: r.memo, now: new Date(at(2026, 12, 14, 10, 30)) });
assert(!again.some(a => a.tag === 'due'), 'sắp đến hạn chỉ nhắc một lần');
// nhắc lần cuối trước hạn 30 phút (đếm giờ làm việc), mỗi hạn một lần, không báo kèm "sắp đến hạn"
{
  const A = [t({ key: 'A-1', due: due(14, 14, 0), estMin: 60 })], m = new Map();
  assert(evaluate({ cfg, tasks: A, memo: m, now: new Date(at(2026, 12, 14, 10, 0)) }).some(a => a.tag === 'due'), '10:00: nhắc sắp đến hạn');
  assert(!evaluate({ cfg, tasks: A, memo: m, now: new Date(at(2026, 12, 14, 13, 25)) }).some(a => a.tag === 'due-last'), '13:25 còn 35 phút: chưa nhắc lần cuối');
  const l = evaluate({ cfg, tasks: A, memo: m, now: new Date(at(2026, 12, 14, 13, 35)) }).find(a => a.tag === 'due-last');
  assert(l, '13:35 còn 25 phút: nhắc lần cuối'); console.log('  ✓ nhắc lần cuối:', l.title, '|', l.body.split('\n')[0]);
  assert.match(l.title, /30 phút/); assert.match(l.body, /còn 25 phút làm việc/); assert.strictEqual(l.snoozable, false);
  assert(!evaluate({ cfg, tasks: A, memo: m, now: new Date(at(2026, 12, 14, 13, 45)) }).some(a => /^due/.test(a.tag)), 'nhắc lần cuối chỉ một lần');
  const f = evaluate({ cfg, tasks: A, memo: new Map(), now: new Date(at(2026, 12, 14, 13, 40)) });
  assert.deepStrictEqual(f.map(a => a.tag).filter(x => /^due/.test(x)), ['due-last'], 'chưa từng báo: chỉ báo lần cuối, không kèm "sắp đến hạn"');
  assert.deepStrictEqual(evaluate({ cfg, tasks: [t({ key: 'A-1', due: due(14, 13, 45), estMin: 60 })], memo: new Map(), now: new Date(at(2026, 12, 14, 11, 55)) }).map(a => a.tag).filter(x => x === 'due-last'), [], '11:55, hạn 13:45: còn 35 phút làm việc (trừ nghỉ trưa) -> chưa nhắc');
  assert(evaluate({ cfg, tasks: [t({ key: 'A-1', due: due(14, 13, 45), estMin: 60 })], memo: new Map(), now: new Date(at(2026, 12, 14, 13, 16)) }).some(a => a.tag === 'due-last'), '13:16, hạn 13:45: còn 29 phút -> nhắc');
  assert(!evaluate({ cfg: { ...cfg, notifyLastCall: false }, tasks: A, memo: new Map(), now: new Date(at(2026, 12, 14, 13, 40)) }).some(a => a.tag === 'due-last'), 'tắt thì không nhắc lần cuối');
  assert(evaluate({ cfg: { ...cfg, lastCallMinutes: 60 }, tasks: A, memo: new Map(), now: new Date(at(2026, 12, 14, 13, 20)) }).some(a => a.tag === 'due-last'), 'đổi thành 60 phút: 13:20 (còn 40) đã nhắc');
}
// quá hạn: nhắc ngay, rồi chỉ nhắc lại 8h15 ngày làm việc sau
const od = [t({ key: 'A-1', due: due(14, 9, 0), estMin: 60 })], memo = new Map();
assert(evaluate({ cfg, tasks: od, memo, now: new Date(at(2026, 12, 14, 10, 0)) }).some(a => a.tag === 'due'), 'quá hạn nhắc ngay');
assert(!evaluate({ cfg, tasks: od, memo, now: new Date(at(2026, 12, 14, 15, 0)) }).some(a => a.tag === 'due'), 'cùng ngày không nhắc lại');
assert(evaluate({ cfg, tasks: od, memo, now: new Date(at(2026, 12, 15, 8, 15)) }).some(a => a.tag === 'due') || R.onLeave(cfg, at(2026, 12, 15, 8, 15)), 'hôm sau 8h15 nhắc lại (hoặc đang nghỉ phép)');
// thiếu trường KI
r = run(at(2026, 12, 14, 10, 0), [t({ key: 'A-9', due: null, estMin: null })]); assert(tags(r).includes('incomplete')); console.log('  ✓ thiếu KI:', r.out.find(a => a.tag === 'incomplete').body);
console.log('✅ tất cả kiểm thử logic quy định đạt');

// ---- sự kiện: bug mới, việc mới, mở lại, đổi hạn ----
const { diffEvents } = require('../../src/notifier');
const base = [t({ key: 'G-1', due: at(2026, 12, 20, 17, 30) - 0, reopen: 0, state: 'In Progress', reporterLogin: 'boss' })];
const snap = diffEvents({ tasks: base, mentions: [], seen: null, me: 'me', cfg }).seen;
assert.strictEqual(diffEvents({ tasks: base, mentions: [], seen: null, me: 'me', cfg }).alerts.length, 0, 'lần đầu chỉ lập mốc');
const ev = (tasks, c = cfg, m = []) => diffEvents({ tasks, mentions: m, seen: snap, me: 'me', cfg: c }).alerts;
const tg = a => a.map(x => x.tag).sort();
let a = ev([...base, t({ key: 'G-2', type: 'Bug', state: 'New', severity: 'Nghiêm trọng', env: 'Production', reporter: 'Tester An', reporterLogin: 'qa1' })]);
assert.deepStrictEqual(tg(a), ['bug']); assert.match(a[0].title, /🔴.*bug mới/); assert.match(a[0].body, /Nghiêm trọng.*Production.*Tester An/); console.log('  ✓ bug mới:', a[0].title, '|', a[0].body.split('\n')[0]);
a = ev([...base, t({ key: 'G-3', type: 'Task', due: at(2026, 12, 22, 10, 0), estMin: 120, reporter: 'Sếp', reporterLogin: 'boss' })]);
assert.deepStrictEqual(tg(a), ['assigned']); console.log('  ✓ việc mới:', a[0].body.split('\n')[0]);
assert.deepStrictEqual(tg(ev([...base, t({ key: 'G-4', reporterLogin: 'me' })])), ['assigned'], 'tự giao cho mình ngoài app vẫn báo');
a = ev([t({ ...base[0], state: 'Reopened', reopen: 1 })]); assert.deepStrictEqual(tg(a), ['reopened']); console.log('  ✓ mở lại:', a[0].title);
a = ev([t({ ...base[0], reopen: 2 })]); assert.deepStrictEqual(tg(a), ['reopened'], 'tăng số lần mở lại');
a = ev([...base, t({ key: 'G-5', state: 'Reopened', reopen: 2, reporterLogin: 'qa1' })]); assert.deepStrictEqual(tg(a), ['reopened'], 'đóng rồi quay lại dưới dạng Reopened');
a = ev([t({ ...base[0], due: at(2026, 12, 21, 10, 0) })]); assert.deepStrictEqual(tg(a), ['duechange']); console.log('  ✓ đổi hạn:', a[0].body);
a = ev([t({ ...base[0], lastComment: { at: 5, login: 'dev2' } })]); assert.deepStrictEqual(tg(a), ['comment']);
assert.deepStrictEqual(tg(ev(base, cfg, [t({ key: 'M-1' })])), ['mention']);
assert.deepStrictEqual(ev([...base, t({ key: 'G-2', type: 'Bug', reporterLogin: 'qa1' })], { ...cfg, notifyBug: false }), [], 'tắt thông báo bug');
assert.deepStrictEqual(ev([t({ ...base[0], due: 5 })], { ...cfg, notifyDueChange: false }), [], 'tắt thông báo đổi hạn');
a = ev([t({ ...base[0], state: 'Testing' })]); assert.deepStrictEqual(tg(a), ['statechange']); assert.match(a[0].body, /In Progress → Testing/); console.log('  ✓ đổi trạng thái:', a[0].body);
assert.deepStrictEqual(ev([t({ ...base[0], state: 'Testing' })], { ...cfg, notifyState: false }), [], 'tắt thông báo đổi trạng thái');
// việc đã đóng (rời danh sách đang mở) vẫn báo trạng thái cuối
const dep = diffEvents({ tasks: [], departed: [t({ ...base[0], state: 'Closed', resolved: 1 })], mentions: [], seen: snap, me: 'me', cfg }).alerts;
assert.deepStrictEqual(tg(dep), ['statechange']); assert.match(dep[0].body, /In Progress → Closed/);
// QA phụ trách: việc mới sang Testing mới báo; lần đầu (chưa có mốc testing) chỉ lập mốc
const q = t({ key: 'Q-1', summary: 'cần test', assignee: 'Dev A' });
const seenQ = diffEvents({ tasks: base, mentions: [], testing: [], seen: snap, me: 'me', cfg }).seen;
assert.deepStrictEqual(diffEvents({ tasks: base, mentions: [], testing: [q], seen: snap, me: 'me', cfg }).alerts, [], 'chưa có mốc testing thì không báo');
a = diffEvents({ tasks: base, mentions: [], testing: [q], seen: seenQ, me: 'me', cfg }).alerts; assert.deepStrictEqual(tg(a), ['testing']); assert.match(a[0].body, /Q-1.*Dev A/);
assert.deepStrictEqual(diffEvents({ tasks: base, mentions: [], testing: [q], seen: diffEvents({ tasks: base, mentions: [], testing: [q], seen: snap, me: 'me', cfg }).seen, me: 'me', cfg }).alerts, [], 'đã báo rồi không báo lại');
console.log('  ✓ QA phụ trách:', a[0].body.split('\n')[0]);
// việc mình báo cáo / là QA (không giao cho mình): đổi trạng thái bởi người khác thì báo; do mình đổi thì không
const w0 = t({ key: 'W-1', summary: 'bug của tôi báo', state: 'Testing', updaterLogin: 'dev9', reporterLogin: 'me' });
const seenW = diffEvents({ tasks: base, mentions: [], watched: [w0], seen: snap, me: 'me', cfg }).seen;
assert.deepStrictEqual(diffEvents({ tasks: base, mentions: [], watched: [w0], seen: snap, me: 'me', cfg }).alerts, [], 'chưa có mốc watch thì chỉ lập mốc');
a = diffEvents({ tasks: base, mentions: [], watched: [t({ ...w0, state: 'In Progress', updater: 'Dev Nine' })], seen: seenW, me: 'me', cfg }).alerts;
assert.deepStrictEqual(tg(a), ['watchstate']); assert.match(a[0].body, /W-1.*Testing → In Progress.*Dev Nine/); console.log('  ✓ người báo cáo/QA:', a[0].body);
assert.deepStrictEqual(diffEvents({ tasks: base, mentions: [], watched: [t({ ...w0, state: 'Closed', updaterLogin: 'me' })], seen: seenW, me: 'me', cfg }).alerts, [], 'tự mình đổi thì không báo');
a = diffEvents({ tasks: base, mentions: [], watched: [], departed: [t({ ...w0, state: 'Closed', resolved: 1, updater: 'Dev Nine' })], seen: seenW, me: 'me', cfg }).alerts;
assert.deepStrictEqual(tg(a), ['watchstate']); assert.match(a[0].body, /Testing → Closed/);
// tuỳ chọn cài đặt: tắt theo vai trò, lọc theo trạng thái đích
const chg = (c, over = {}) => diffEvents({ tasks: base, mentions: [], watched: [t({ ...w0, state: 'Closed', ...over })], seen: seenW, me: 'me', cfg: { ...cfg, ...c } }).alerts;
assert.deepStrictEqual(chg({ notifyStateReporter: false }), [], 'tắt báo việc tôi báo cáo');
assert.deepStrictEqual(tg(chg({ notifyStateReporter: false }, { reporterLogin: 'x', qaLogins: ['me'] })), ['watchstate'], 'là QA vẫn báo');
assert.deepStrictEqual(chg({ notifyStateQA: false }, { reporterLogin: 'x', qaLogins: ['me'] }), [], 'tắt báo vai trò QA');
assert.deepStrictEqual(tg(chg({ notifyStateList: ['Closed'] })), ['watchstate'], 'đúng trạng thái đích');
assert.deepStrictEqual(chg({ notifyStateList: ['Testing', 'On Hold'] }), [], 'không thuộc danh sách trạng thái chọn');
assert.deepStrictEqual(ev([t({ ...base[0], state: 'Testing' })], { ...cfg, notifyStateMine: false }), [], 'tắt báo việc giao cho tôi');
// comment mới ở việc mình báo cáo / là QA
const wc0 = t({ key: 'C-1', summary: 'việc tôi báo cáo', reporterLogin: 'me', lastComment: { at: 100, login: 'dev9' } });
const sW = diffEvents({ tasks: base, mentions: [], watched: [wc0], seen: snap, me: 'me', cfg }).seen;
assert.deepStrictEqual(diffEvents({ tasks: base, mentions: [], watched: [wc0], seen: snap, me: 'me', cfg }).alerts, [], 'lần đầu chỉ lập mốc comment');
const wcm = (o, c = {}) => diffEvents({ tasks: base, mentions: [], watched: [t({ ...wc0, ...o })], seen: sW, me: 'me', cfg: { ...cfg, ...c } }).alerts;
a = wcm({ lastComment: { at: 200, login: 'dev9' } }); assert.deepStrictEqual(tg(a), ['watchcomment']); console.log('  ✓ comment ở việc tôi báo cáo:', a[0].body);
assert.deepStrictEqual(wcm({ lastComment: { at: 200, login: 'me' } }), [], 'comment của chính mình không báo');
assert.deepStrictEqual(wcm({ lastComment: { at: 100, login: 'dev9' } }), [], 'không có comment mới');
assert.deepStrictEqual(wcm({ lastComment: { at: 200, login: 'dev9' } }, { notifyCommentReporter: false }), [], 'tắt báo comment việc tôi báo cáo');
assert.deepStrictEqual(tg(wcm({ reporterLogin: 'x', qaLogins: ['me'], lastComment: { at: 200, login: 'dev9' } }, { notifyCommentReporter: false })), ['watchcomment'], 'là QA vẫn báo');
assert.deepStrictEqual(wcm({ lastComment: { at: 200, login: 'dev9' } }, { notifyComment: false }), [], 'tắt toàn bộ comment');
assert.deepStrictEqual(tg(ev([t({ ...base[0], state: 'Testing' })], { ...cfg, notifyStateList: ['testing'] })), ['statechange'], 'không phân biệt hoa thường');
// các cải thiện luồng thông báo
assert.deepStrictEqual(ev([t({ ...base[0], state: 'Testing', updaterLogin: 'me' })]), [], 'tự đổi trạng thái việc giao cho mình thì không báo');
assert.deepStrictEqual(ev([t({ ...base[0], due: at(2026, 12, 21, 10, 0), updaterLogin: 'me' })]), [], 'tự đổi hạn thì không báo');
{ // vừa sang Testing mà mình là QA: chỉ 1 thông báo ("cần test"), không thêm "đổi trạng thái"
  const q1 = t({ key: 'Q-9', state: 'In Progress', qaLogins: ['me'], updaterLogin: 'dev' });
  const sQ = diffEvents({ tasks: base, mentions: [], testing: [], watched: [q1], seen: snap, me: 'me', cfg }).seen;
  const al = diffEvents({ tasks: base, mentions: [], testing: [{ ...q1, state: 'Testing' }], watched: [{ ...q1, state: 'Testing' }], seen: sQ, me: 'me', cfg }).alerts;
  assert.deepStrictEqual(tg(al), ['testing'], 'không báo trùng đổi trạng thái + cần test'); assert(al.every(x => x.event), 'sự kiện được đánh dấu event');
}
{ // task rời danh sách mà tra cứu lỗi: giữ mốc, lượt sau tra được thì vẫn báo
  const gone = diffEvents({ tasks: [], mentions: [], carry: ['G-1'], seen: snap, me: 'me', cfg }).seen;
  assert(gone.assigned.includes('G-1') && gone.meta['G-1'].state === 'In Progress', 'giữ mốc để thử lại');
  const retry = diffEvents({ tasks: [], mentions: [], departed: [t({ ...base[0], state: 'Closed', resolved: 1, updaterLogin: 'boss' })], seen: gone, me: 'me', cfg }).alerts;
  assert.deepStrictEqual(tg(retry), ['statechange']);
  assert(!diffEvents({ tasks: [], mentions: [], departed: [], seen: gone, me: 'me', cfg }).seen.assigned.includes('G-1'), 'tra cứu xong thì bỏ mốc');
}
console.log('✅ kiểm thử sự kiện đạt');
