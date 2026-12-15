const fs = require('fs');
const rd = f => fs.readFileSync(f, 'utf8');

// ---- youtrack.js: dò yêu cầu bắt buộc thật của server ----
let y = rd('src/youtrack.js');
y = y.replace("  // Mô tả mẫu của dự án:", `  // Đồng bộ field bắt buộc "thật" từ server (giống web): với mỗi Loại việc, tạo draft tạm rồi thử commit khi chưa có tiêu đề.
  // Server (workflow của công ty) trả lỗi liệt kê những gì còn thiếu; field thiếu thì điền tạm rồi thử tiếp.
  // Kết quả: { 'Bug': { fields: ['Assignee','Hạn','Mức độ lỗi',…], notes: ['tiêu đề cụ thể hơn (ít nhất 15 ký tự…)', 'mô tả…'] }, … }
  async requirements(projectId) {
    const hit = requirementsCache.get(projectId);
    if (hit && Date.now() - hit.at < 30 * 60e3) return hit.map;
    const pf = await this.projectFields(projectId), byName = n => pf.find(f => f.name.toLowerCase() === String(n).toLowerCase());
    const typeField = byName('Loại việc');
    if (!typeField) return {};
    const me = await this.me();
    const sample = f => {
      if (f.kind === 'user') return me.login;
      if (f.kind === 'select') return f.options[0]?.value;
      if (f.kind === 'datetime') { const d = new Date(); d.setDate(d.getDate() + 3); while ([0, 6].includes(d.getDay())) d.setDate(d.getDate() + 1); d.setHours(10, 0, 0, 0); return d.getTime(); }
      if (f.kind === 'date') return Date.now();
      if (f.kind === 'period') return '1h';
      if (f.kind === 'number') return 1;
      return 'x';
    };
    const splitTop = s => { // tách theo dấu phẩy nằm ngoài ngoặc
      const out = []; let depth = 0, cur = '';
      for (const ch of s) {
        if (ch === '(') depth++; else if (ch === ')') depth = Math.max(0, depth - 1);
        if (ch === ',' && !depth) { out.push(cur.trim()); cur = ''; } else cur += ch;
      }
      if (cur.trim()) out.push(cur.trim());
      return out.map(x => x.replace(/\\.$/, '')).filter(Boolean);
    };
    const map = {};
    for (const type of typeField.options.map(o => o.value)) {
      const d = await this.req('/users/me/drafts', { method: 'POST', query: { fields: 'id' }, body: { project: { id: projectId } } });
      const fields = [typeField.name], notes = [];
      try {
        await this.req('/issues/' + d.id, { method: 'POST', query: { fields: 'id' }, body: { customFields: [this.buildField({ name: typeField.name, ft: typeField.ft, value: type })] } });
        for (let i = 0; i < 15; i++) {
          let res;
          try { // summary rỗng nên server không thể tạo issue thật; nếu lỡ tạo được thì xóa ngay
            res = await this.req('/issues', { method: 'POST', query: { draftId: d.id, fields: 'id' }, body: { summary: '' } });
            if (res?.id) await this.req('/issues/' + res.id, { method: 'DELETE' }).catch(() => {});
            break;
          } catch (e) {
            const j = e.body || {};
            if (j.error === 'Field required' && j.error_field) {
              const f = byName(j.error_field);
              if (!fields.includes(j.error_field)) fields.push(j.error_field);
              if (!f) break;
              await this.req('/issues/' + d.id, { method: 'POST', query: { fields: 'id' }, body: { customFields: [this.buildField({ name: f.name, ft: f.ft, value: sample(f) })] } });
              continue;
            }
            const m = /còn thiếu:\\s*([\\s\\S]*)$/i.exec(j.error_description || '');
            if (m) for (const item of splitTop(m[1])) { const f = byName(item); if (f) { if (!fields.includes(f.name)) fields.push(f.name); } else notes.push(item); }
            else if (j.error_description) log.info('requirements', 'Lỗi không phân tích được: ' + j.error_description);
            break;
          }
        }
      } catch (e) { log.warn('requirements', \`Dò loại "\${type}" lỗi: \${e.message}\`); }
      finally { await this.req('/issues/' + d.id, { method: 'DELETE' }).catch(() => {}); }
      map[type] = { fields, notes };
    }
    log.info('requirements', 'Yêu cầu bắt buộc theo server', map);
    requirementsCache.set(projectId, { at: Date.now(), map });
    return map;
  }

  // Mô tả mẫu của dự án:`);
y = y.replace("const draftFieldsCache = new Map();", "const requirementsCache = new Map(); // projectId -> { at, map }\nconst draftFieldsCache = new Map();");
// req(): gắn body lỗi (JSON) vào exception để phân tích
y = y.replace("      throw new Error(`YouTrack ${res.status}: ${String(msg).slice(0, 300)}`);", "      const err = new Error(`YouTrack ${res.status}: ${String(msg).slice(0, 300)}`);\n      try { err.body = JSON.parse(text); } catch { /* không phải JSON */ }\n      throw err;");
fs.writeFileSync('src/youtrack.js', y);

// ---- main + preload ----
let m = rd('src/main.js');
m = m.replace("ipcMain.handle('projects:template'", "ipcMain.handle('projects:requirements', (_e, id) => client().requirements(id).catch(e => { log.error('requirements', e.message); return null; }));\nipcMain.handle('projects:template'");
fs.writeFileSync('src/main.js', m);
let p = rd('src/preload.js');
p = p.replace("  projectTemplate: call('projects:template'),", "  projectTemplate: call('projects:template'),\n  projectRequirements: call('projects:requirements'),");
fs.writeFileSync('src/preload.js', p);

// ---- renderer ----
let a = rd('src/renderer/app.js');
a = a.replace("let projTemplate = '', autoDesc = '';", "let reqMap = null; // yêu cầu bắt buộc thật theo Loại việc, dò từ server (null = chưa có / không dò được → dùng quy tắc có sẵn)\nlet projTemplate = '', autoDesc = '';");
a = a.replace("    projTemplate = '';\n", "    projTemplate = ''; reqMap = null;\n    const pid = $('#n-project').value;\n    api.projectRequirements(pid).then(map => { if (pid === $('#n-project').value) { reqMap = map && Object.keys(map).length ? map : null; refreshHint(); } }).catch(() => {}); // dò field bắt buộc từ server, chạy nền\n");
// helper + cập nhật dấu * và gợi ý
a = a.replace("// Gợi ý theo Loại việc / dự án (Bug, việc cha, GAME)\nfunction refreshHint() {", `// Yêu cầu bắt buộc của loại việc đang chọn theo server (nếu đã dò được)
const reqNow = () => { const t = ctl('Loại việc')?.value; return reqMap && reqMap[t] ? reqMap[t] : null; };
const isReq = f => { const r = reqNow(); return f.required || (r ? r.fields.some(n => norm(n) === norm(f.name)) : forced(f) && !(norm(f.name) === 'estimation' && ($('#n-isparent').checked || ctl('Loại việc')?.value === 'Bug'))); };

// Gợi ý theo Loại việc / dự án (Bug, việc cha, GAME)
function refreshHint() {`);
a = a.replace("  const est = ctl('Estimation')?.parentElement?.firstChild;\n  if (est && est.nodeType === 3) est.nodeValue = 'Estimation' + (type === 'Bug' || $('#n-isparent').checked ? '' : ' *');",
`  projFields.forEach((f, i) => { // dấu * theo yêu cầu thật của server
    const t = $('#n-fields [data-i="' + i + '"]')?.parentElement?.firstChild;
    if (t && t.nodeType === 3) t.nodeValue = f.name + (isReq(f) ? ' *' : '');
  });
  const sv = reqNow();
  if (sv) lines.push('Theo hệ thống YouTrack, loại "' + type + '" bắt buộc: ' + sv.fields.join(', ') + (sv.notes.length ? '; ' + sv.notes.join('; ') : '') + '.');`);
// validate
a = a.replace(/  const need = \['Loại việc', 'Assignee', 'Hạn', \.\.\.\(isParent \|\| type === 'Bug' \? \[\] : \['Estimation'\]\)\];\n  if \(type === 'Bug'\) need\.push\('Mức độ lỗi', 'Môi trường lỗi', 'QA phụ trách'\);\n/,
`  const sv = reqMap && reqMap[type];
  let need;
  if (sv) need = sv.fields.filter(n => !(isParent && norm(n) === 'estimation')); // đã đồng bộ từ server
  else {
    need = ['Loại việc', 'Assignee', 'Hạn', ...(isParent || type === 'Bug' ? [] : ['Estimation'])];
    if (type === 'Bug') need.push('Mức độ lỗi', 'Môi trường lỗi', 'QA phụ trách');
  }
  for (const note of sv?.notes || []) { // yêu cầu dạng văn bản của workflow: tiêu đề tối thiểu N ký tự, mô tả không để trống
    const min = /tiêu đề.*?(\\d+)\\s*ký tự/i.exec(note);
    if (min && $('#n-summary').value.trim().length < Number(min[1])) errs.push('Tiêu đề phải có ít nhất ' + min[1] + ' ký tự, ghi rõ làm gì cho hệ thống nào.');
    if (/^mô tả/i.test(note) && descEd.isEmpty()) errs.push('Mô tả không được để trống (điền các mục trong khung mẫu).');
  }
`);
fs.writeFileSync('src/renderer/app.js', a);
console.log('ok');
