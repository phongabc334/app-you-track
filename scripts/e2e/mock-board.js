// YouTrack giả cho tab Bảng: bảng Agile 6 cột, 3 dự án (API không có trạng thái Fixed), WEB-5 bị workflow từ chối đổi trạng thái.
// Chạy: node scripts/e2e/mock-board.js (cổng 5181, token test-token), rồi scenario-board.js
const http = require('http');
const H = 36e5, now = Date.now(), noon = new Date().setHours(23, 0, 0, 0);
const U = { demo: 'Demo User', binh: 'Trần Bình', chi: 'Lê Chi' };
const FULL = ['New', 'In Progress', 'Testing', 'On Hold', 'Reopened', 'Closed', 'Cancelled', 'Fixed - Chưa build', 'Fixed - Đã build', 'Done'];
const STATES = { WEB: FULL, APP: FULL, API: ['New', 'In Progress', 'Testing', 'Closed', 'Blocked'] };
const DONE = ['Done', 'Closed', 'Cancelled'];
const mk = (n, key, summary, type, who, state, due, est, resolved, parent) => ({ n, key, summary, type, who, state, due, est, resolved, parent });
const db = [
  mk(1, 'WEB-1', 'Nâng cấp trang thanh toán', 'Feature', 'demo', 'In Progress', noon + 48 * H, null),
  mk(2, 'WEB-2', 'Cập nhật dữ liệu đơn hàng', 'Task', 'demo', 'In Progress', noon, 210, null, 'WEB-1'),
  mk(3, 'WEB-3', 'Màn chọn cách thanh toán', 'Task', 'demo', 'Closed', now - 30 * H, 300, now - 24 * H, 'WEB-1'),
  mk(4, 'WEB-4', 'Lỗi không đổi được mật khẩu', 'Bug', 'binh', 'Fixed - Đã build', now - 2 * H, null),
  mk(5, 'WEB-5', 'Việc bị server từ chối đổi trạng thái', 'Task', 'chi', 'New', noon + 24 * H, 60),
  mk(6, 'APP-6', 'Trang giới thiệu tính năng mới', 'User Story', 'chi', 'New', noon + 72 * H, null),
  mk(7, 'API-7', 'Viết tài liệu tích hợp', 'Task', 'binh', 'Testing', noon + 24 * H, 120),
  mk(8, 'API-8', 'Chờ bên đối tác mở cổng', 'Task', 'binh', 'Blocked', noon + 24 * H, 60),
  mk(9, 'WEB-9', 'Xong từ lâu, không được hiện', 'Task', 'demo', 'Closed', now - 900 * H, 60, now - 800 * H),
];
if (process.env.MANY) ['Vũ Yến', 'Lê Phong', 'Hoàng Bách', 'Ngô Hải', 'Đỗ Mai', 'Phạm Quân', 'Bùi Sơn', 'Trịnh Hà', 'Nguyễn Bá Ngọc', 'Đặng Thu', 'Võ Long', 'Hồ Nam', 'Mai Anh', 'Lý Khôi'].forEach((name, i) => { // MANY=1: nhiều người, để xem nút "…"
  U['u' + i] = name; db.push(mk(20 + i, 'WEB-' + (20 + i), 'Việc của ' + name, 'Task', 'u' + i, 'New', noon + 24 * H, 60));
});
const P = { WEB: 'Website', APP: 'App khách hàng', API: 'Cổng API' };
const ref = i => ({ id: '2-' + i.n, idReadable: i.key, summary: i.summary, resolved: i.resolved || null });
const LONG = 'Các bước tái hiện:\n\n1. Thực hiện chat với một câu hỏi có chi phí lớn hơn mức hiện tại\n2. Kiểm tra kết quả và số dư sau khi thực hiện\n\nKết quả thực tế:\n\n- Hệ thống vẫn cho phép thực hiện thành công\n- Số dư chuyển sang giá trị âm\n\nKết quả mong muốn:\n\n- Hệ thống từ chối yêu cầu và hiển thị thông báo lỗi phù hợp\n- Số dư được giữ ở mức 0\n\n(Kèm ảnh/video nếu có)';
// task số 2 có ảnh đính kèm không chèn trong mô tả (như ảnh tải lên ở web) + một file không phải ảnh
const ATT = ['#e74c3c', '#2e86de', '#27ae60'].map((c, k) => ({ id: 'a' + k, name: `ảnh-${k}.png`, url: `/api/files/a${k}?sign=x&c=${encodeURIComponent(c)}`, mimeType: 'image/png' })).concat([{ id: 'a9', name: 'log.txt', url: '/api/files/a9?sign=x', mimeType: 'text/plain' }]);
const EXTRA = [['Priority', 'Normal'], ['QA phụ trách', 'Trần Bình'], ['Mức độ lỗi', 'Cao'], ['Môi trường lỗi', 'Kiểm thử'], ['Tình trạng hạn', 'Sắp đến hạn']].map(([name, v]) => ({ $type: 'SingleEnumIssueCustomField', name, value: { name: v } }));
const out = i => {
  const p = i.key.split('-')[0], kids = db.filter(x => x.parent === i.key), par = db.find(x => x.key === i.parent);
  return { ...ref(i), created: now - 99 * H, updated: i.updated || now, description: i.n === 2 ? LONG : '**Mục tiêu:** thử', comments: COMMENTS[i.n] || [], attachments: i.n === 2 ? ATT : [], project: { id: p, shortName: p, name: P[p] }, reporter: { login: 'demo', fullName: U.demo },
    links: [...(kids.length ? [{ direction: 'OUTWARD', linkType: { name: 'Subtask', sourceToTarget: 'parent for', targetToSource: 'subtask of' }, issues: kids.map(ref) }] : []), ...(par ? [{ direction: 'INWARD', linkType: { name: 'Subtask', sourceToTarget: 'parent for', targetToSource: 'subtask of' }, issues: [ref(par)] }] : [])],
    customFields: [
      { $type: 'StateIssueCustomField', name: 'Trạng thái', value: { name: i.state }, projectCustomField: { bundle: { values: STATES[p].map(name => ({ name })) } } },
      { $type: 'SingleEnumIssueCustomField', name: 'Loại việc', value: { name: i.type } }, { $type: 'SimpleIssueCustomField', name: 'Hạn', value: i.due },
      { $type: 'PeriodIssueCustomField', name: 'Estimation', value: i.est ? { minutes: i.est, presentation: i.est + 'm' } : null },
      { $type: 'SingleUserIssueCustomField', name: 'Assignee', value: { login: i.who, fullName: U[i.who] } }, ...(i.n === 2 ? EXTRA : []),
    ] };
};
const col = (ordinal, isResolved, ...n) => ({ ordinal, isResolved, fieldValues: n.map(name => ({ name })) });
const state = { field: { name: 'Trạng thái', fieldType: { id: 'state[1]' } } };
const AGILES = [
  { id: 'b1', name: 'Kỹ thuật - Sprint', status: { valid: true }, projects: [{ shortName: 'WEB' }, { shortName: 'APP' }], columnSettings: { ...state, columns: [col(1, false, 'In Progress', 'Reopened'), col(0, false, 'New'), col(3, false, 'Testing'), col(4, false, 'On Hold'), col(5, true, 'Done', 'Closed', 'Cancelled'), col(2, false, 'Fixed - Chưa build', 'Fixed - Đã build')] } },
  { id: 'b2', name: 'Bảng hỏng', status: { valid: false }, projects: [{ shortName: 'WEB' }], columnSettings: { ...state, columns: [col(0, false, 'To do')] } },
];
const FIELDS = [['Loại việc', 'enum[1]', ['Feature', 'Task', 'Bug']], ['Assignee', 'user[1]', []], ['Hạn', 'date and time', null], ['Estimation', 'period', null],
  ['Trạng thái', 'state[1]', FULL], ['Ngoài kế hoạch', 'enum[1]', ['Có'], ['Trạng thái', FULL.slice(1)]], ['Mức độ lỗi', 'enum[1]', ['Cao', 'Thấp'], ['Loại việc', ['Bug']]], ['Môi trường lỗi', 'enum[1]', ['Kiểm thử'], ['Loại việc', ['Bug']]],
  ['Hạn lúc giao', 'date and time', null], ['Hoàn thành lúc', 'date and time', null, ['Trạng thái', DONE]]]
  .map(([name, id, v, when], ordinal) => ({ condition: when && { showForNullValue: false, field: { field: { name: when[0] } }, values: when[1].map(name => ({ name })) }, ordinal, canBeEmpty: name !== 'Loại việc', defaultValues: name === 'Loại việc' ? [{ name: 'Task' }] : name === 'Trạng thái' ? [{ name: 'New' }] : [], field: { name, fieldType: { id } }, bundle: v && (id === 'user[1]' ? { aggregatedUsers: Object.entries(U).map(([login, fullName]) => ({ login, fullName })) } : { values: v.map(name => ({ name })) }) }));
// Lịch sử của WEB-2, có cả field hệ thống tự điền; kéo thẻ trên bảng thì ghi thêm. WEB-4: đọc lịch sử bị lỗi.
const by = l => ({ login: l, fullName: U[l] });
const act = (n, at, who, category, field, type, removed, added) => ({ n, timestamp: at, author: by(who), category: { id: category + 'Category' }, field: { presentation: field, customField: type && { fieldType: { id: type } } }, removed, added });
const acts = [
  act(2, now - 30 * H, 'binh', 'IssueCreated', 'created', null, [], []),
  act(2, now - 29 * H, 'binh', 'Links', 'Subtask of', null, [], [{ idReadable: 'WEB-1' }]),
  act(2, now - 28 * H, 'binh', 'CustomField', 'Assignee', 'user[1]', [by('chi')], [by('demo')]),
  act(2, now - 27 * H, 'demo', 'CustomField', 'Estimation', 'period', null, 'PT3H30M'),
  act(2, now - 26 * H, 'demo', 'CustomField', 'Hạn', 'date and time', now - 20 * H, noon),
  act(2, now - 26 * H, 'demo', 'CustomField', 'Tình trạng hạn', 'enum[1]', [{ name: 'Sắp đến hạn' }], []),
  act(2, now - 5 * H, 'demo', 'CustomField', 'Trạng thái', 'state[1]', [{ name: 'New' }], [{ name: 'In Progress' }]),
  act(2, now - 3 * H, 'chi', 'Summary', 'summary', null, 'Cập nhật dữ liệu', 'Cập nhật dữ liệu đơn hàng'),
];
const say = (id, who, at, text, more) => ({ id, text, created: at, updated: at, author: by(who), attachments: [], reactions: [], ...more });
const COMMENTS = { 2: [
  say('c0', 'binh', now - 50 * H, 'Cập nhật giúp mình phần đơn hàng nhé'),
  say('c1', 'demo', now - 49 * H, 'Đã nhận việc'),
  say('c2', 'chi', now - 60e3 * 9, 'Đổi hạn lần 1 từ 17h30 ngày 16/12 sang 17h30 ngày 17/12. Nếu lý do khách quan, PM hoặc Trưởng nhóm tích **Trễ do khách quan**.'),
  say('c3', 'chi', now - 60e3 * 8, 'Lý do dời hạn: lỗi bên đối tác', { updated: now - 60e3 * 2, reactions: [{ id: 'r1', reaction: '👍', author: by('demo') }] }),
] };
let lastAvatar = null; // yêu cầu đổi avatar gần nhất
let lastCreate = null; // nội dung lần tạo task gần nhất, để kiểm tra field nào được gửi
http.createServer((q, r) => {
  let b = ''; q.on('data', d => b += d); q.on('end', () => {
    const u = new URL(q.url, 'http://x'), p = u.pathname, query = u.searchParams.get('query') || '';
    const send = (o, c = 200) => { r.statusCode = c; r.setHeader('content-type', 'application/json'); r.end(JSON.stringify(o)); };
    if (q.headers.authorization !== 'Bearer test-token') return send({ error: 'Unauthorized' }, 401);
    console.log(q.method, p, query, q.method === 'POST' ? b.slice(0, 200) : '');
    if (p === '/api/users/1-1/profiles/avatar' && q.method === 'POST') { lastAvatar = JSON.parse(b); return send({ type: lastAvatar.type }); }
    if (p === '/api/__last-avatar') return send(lastAvatar || {});
    const file = p.startsWith('/api/files/') && ATT.find(a => a.url.split('?')[0] === p && (a.body !== undefined || a.mimeType === 'text/plain'));
    if (file) { r.writeHead(200, { 'Content-Type': file.mimeType }); return r.end(file.body ?? 'dòng log 1\ndòng log 2 <b>không phải HTML</b>'); }
    if (p.startsWith('/api/files/')) { // ảnh SVG màu theo tham số c (khai báo image/png chỉ để giống thật cũng được: app đọc content-type)
      const c = new URL(q.url, 'http://x').searchParams.get('c') || '#888';
      r.setHeader('content-type', 'image/svg+xml');
      return r.end(`<svg xmlns="http://www.w3.org/2000/svg" width="800" height="500"><rect width="800" height="500" fill="${c}"/><text x="40" y="260" font-size="60" fill="#fff">${p}</text></svg>`);
    }
    if (p === '/api/users/me') return send({ id: '1-1', login: 'demo', fullName: U.demo });
    if (p === '/api/users/me/drafts') return send({ id: 'draft', description: '**Mục tiêu:**\n**Việc cần làm:**\n- \n**Tiêu chí hoàn thành:**\n- \n**Tài liệu, link liên quan:**' });
    if (p === '/api/last-create') return send(lastCreate);
    if (p === '/api/agiles') return send(AGILES);
    if (p === '/api/admin/projects') return send([...Object.keys(P).map(k => ({ id: k, shortName: k, name: P[k], archived: false })), { id: 'EMP', shortName: 'EMP', name: 'Dự án chưa có việc', archived: false }, { id: 'OLD', shortName: 'OLD', name: 'Dự án đã lưu trữ', archived: true }]);
    if (/^\/api\/admin\/projects\/\w+\/customFields$/.test(p)) return send(FIELDS);
    if (p.startsWith('/api/admin/customFieldSettings')) return send([{ values: FULL.map(name => ({ name, isResolved: DONE.includes(name) })) }]);
    if (p === '/api/issues' && q.method === 'GET') {
      let l = db.filter(i => (/#Unresolved/.test(query) ? !i.resolved : /#Resolved/.test(query) ? i.resolved : true));
      const only = /project: ([^#]+)/.exec(query); // lọc theo dự án như server thật
      if (only) l = l.filter(i => only[1].includes('{' + i.key.split('-')[0] + '}'));
      if (/for: me/.test(query)) l = l.filter(i => i.who === 'demo');
      return send(l.slice(Number(u.searchParams.get('$skip') || 0)).map(out));
    }
    if (p === '/api/issues' && q.method === 'POST') {
      const j = JSON.parse(b);
      if (!j.summary || u.searchParams.get('draftId')) return send({ error: 'Assertion failed', error_description: 'Chưa tạo được việc' }, 400);
      lastCreate = j;
      const i = mk(db.length + 1, j.project.id + '-' + (db.length + 1), j.summary, 'Task', 'demo', 'New', noon + 24 * H, 60); db.push(i); i.description = j.description;
      return send(ref(i));
    }
    const m = /^\/api\/issues\/2-(\d+)$/.exec(p), it = m && db.find(i => i.n === Number(m[1]));
    const h = /^\/api\/issues\/2-(\d+)\/activities$/.exec(p);
    if (h) return h[1] === '4' ? send({ error_description: 'Lỗi đọc lịch sử' }, 500) : send(acts.filter(a => a.n === Number(h[1])).reverse());
    const rx = /^\/api\/issues\/2-(\d+)\/comments\/(\w+)\/reactions$/.exec(p);
    if (rx && q.method === 'POST') { const c = (COMMENTS[rx[1]] || []).find(x => x.id === rx[2]); const r = { id: 'r' + Date.now(), reaction: JSON.parse(b).reaction, author: by('demo') }; c.reactions.push(r); return send(r); }
    if (/^\/api\/issues\/2-2\/attachments$/.test(p) && q.method === 'POST') { // tải file lên task số 2; tên chứa "loi" thì server từ chối
      const name = Buffer.from(/filename="([^"]*)"/.exec(b)?.[1] || 'file', 'latin1').toString('latin1');
      if (name.includes('loi')) return send({ error_description: 'File quá lớn' }, 400);
      const a = { id: 'u' + ATT.length, name, url: '/api/files/u' + ATT.length + '?sign=x', mimeType: /\.png$/.test(name) ? 'image/png' : 'text/plain' }; ATT.push(a);
      a.body = b.slice(b.indexOf('\r\n\r\n') + 4, b.lastIndexOf('\r\n--'));
      return send([a]);
    }
    if (p === '/api/__say' && q.method === 'POST') { const j = JSON.parse(b), i = db.find(x => x.n === j.n); (COMMENTS[j.n] ||= []).push(say('s' + Date.now(), j.who || 'binh', Date.now(), j.text)); i.updated = Date.now(); return send({}); } // người khác comment (để kiểm thử thông báo)
    const cm = /^\/api\/issues\/2-(\d+)\/comments$/.exec(p);
    if (cm && q.method === 'POST') { (COMMENTS[cm[1]] ||= []).push(say('n' + Date.now(), 'demo', Date.now(), JSON.parse(b).text)); return send({ id: 'x' }); }
    if (it && q.method === 'GET') return send({ ...out(it), comments: COMMENTS[it.n] || [] });
    if (p === '/api/commands') return it?.key === 'WEB-5' || /"2-5"/.test(b) ? send({ error_description: 'Bị từ chối' }, 400) : send({});
    if (it && q.method === 'POST') {
      const s = JSON.parse(b).customFields?.find(f => f.name === 'Trạng thái')?.value.name;
      if (it.key === 'WEB-5') return send({ error: 'Assertion failed', error_description: 'Chưa đủ điều kiện để chuyển trạng thái' }, 400);
      if (s && !STATES[it.key.split('-')[0]].includes(s)) return send({ error_description: 'Sai trạng thái' }, 400);
      if (s) { acts.push(act(it.n, Date.now(), 'demo', 'CustomField', 'Trạng thái', 'state[1]', [{ name: it.state }], [{ name: s }])); it.state = s; it.resolved = DONE.includes(s) ? Date.now() : null; it.updated = Date.now(); }
      return send({ id: 'x' });
    }
    send({});
  });
}).listen(5181, () => console.log('mock board :5181'));
