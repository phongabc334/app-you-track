// YouTrack giả: kiểm tra token, trả task theo định dạng REST thật, từ chối lệnh "Due Date ..." không có ngoặc nhọn.
const http = require('http');
const day = 864e5, today = new Date(), utc = o => Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) + o * day;
const issues = [
  { id: '2-1', idReadable: 'WEB-12', summary: 'Sửa lỗi đăng nhập', created: Date.now() - 9 * day, updated: Date.now() - 3 * day, project: { id: '0-0', shortName: 'WEB', name: 'Website' },
    customFields: [{ $type: 'StateIssueCustomField', name: 'State', value: { $type: 'StateBundleElement', name: 'In Progress' } }, { $type: 'SingleUserIssueCustomField', name: 'Assignee', value: { login: 'demo' } }, { $type: 'DateIssueCustomField', name: 'Due Date', value: utc(-1) }], comments: [] },
  { id: '2-2', idReadable: 'WEB-15', summary: 'Báo cáo doanh thu', created: Date.now(), updated: Date.now(), project: { id: '0-0', shortName: 'WEB', name: 'Website' },
    customFields: [{ $type: 'StateIssueCustomField', name: 'State', value: { name: 'Open' } }, { $type: 'DateIssueCustomField', name: 'Due Date', value: null }], comments: [] },
];
const log = [];
http.createServer((q, r) => {
  let b = ''; q.on('data', d => b += d); q.on('end', () => {
    const url = decodeURIComponent(q.url); log.push(`${q.method} ${url.slice(0, 90)} ${b.slice(0, 120)}`); console.log(log.at(-1));
    r.setHeader('content-type', 'application/json');
    if (q.headers.authorization !== 'Bearer test-token') { r.statusCode = 401; return r.end('{"error":"Unauthorized"}'); }
    const send = (o, c = 200) => { r.statusCode = c; r.end(JSON.stringify(o)); };
    if (url.startsWith('/api/users/me')) return send({ id: '1-1', login: 'demo', fullName: 'Demo User' });
    if (url.startsWith('/api/admin/projects')) return send([{ id: '0-0', name: 'Website', shortName: 'WEB' }]);
    if (url.startsWith('/api/admin/customFieldSettings')) return send([{ values: [{ name: 'Open' }, { name: 'In Progress' }, { name: 'Done' }] }]);
    if (q.method === 'GET' && url.startsWith('/api/issues?')) return send(issues.filter(i => !i.resolved));
    if (q.method === 'POST' && url === '/api/issues?fields=id,idReadable') { const n = { id: '2-9', idReadable: 'WEB-99', ...JSON.parse(b), updated: Date.now(), created: Date.now(), customFields: [], comments: [] }; n.project = { id: '0-0', shortName: 'WEB', name: 'Website' }; issues.push(n); return send({ id: n.id, idReadable: n.idReadable }); }
    if (q.method === 'POST' && url.startsWith('/api/commands')) {
      const { query } = JSON.parse(b);
      if (/^Due Date/i.test(query)) return send({ error: 'Bad Request', error_description: `Unknown command: ${query}` }, 400);
      return send({});
    }
    if (q.method === 'POST' && url.startsWith('/api/issues/')) return send({ id: 'x' });
    send({});
  });
}).listen(5180, () => console.log('mock youtrack :5180'));
