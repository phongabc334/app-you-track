// Client tối giản cho YouTrack REST API (xác thực bằng permanent token).
const ISSUE_FIELDS =
  'id,idReadable,summary,created,updated,resolved,reporter(login,fullName),updater(login,fullName),project(id,shortName,name),' +
  'customFields($type,name,value($type,name,login,fullName,avatarUrl,presentation,minutes)),' +
  'comments(created,author(login)),links(direction,linkType(name),issues(id,idReadable))';

// Bảng: bỏ comment cho nhẹ, thêm resolved của task con để đếm "1/3 task con"
const BOARD_FIELDS = ISSUE_FIELDS.replace('comments(created,author(login)),', '').replace('issues(id,idReadable)', 'issues(id,idReadable,resolved)');

const log = require('./logger');
const { tr } = require('./i18n');
let reqSeq = 0;
const requirementsCache = new Map(); // projectId -> { at, map }
const draftFieldsCache = new Map(); // projectId -> { at, list }

class YouTrack {
  constructor({ baseUrl, token, dueField = 'Due Date', stateField = 'State', dueTime = '17:30' }) {
    this.dueTime = dueTime;
    this.baseUrl = (baseUrl || '').trim().replace(/\/+$/, '');
    this.token = token;
    this.dueField = dueField;
    this.stateField = stateField;
  }

  async req(path, { method = 'GET', body, query, form } = {}) {
    if (!this.baseUrl || !this.token) throw new Error(tr('error.noUrlToken'));
    const qs = query ? '?' + new URLSearchParams(query) : '';
    const rid = ++reqSeq, t0 = Date.now();
    log.info('http', `→ [r${rid}] ${method} /api${path}${qs}`, form ? { body: '<multipart/form-data>' } : body ? { body } : undefined);
    let res;
    try {
      res = await fetch(`${this.baseUrl}/api${path}${qs}`, {
        method,
        headers: {
          Authorization: `Bearer ${this.token}`,
          Accept: 'application/json',
          ...(form ? {} : { 'Content-Type': 'application/json' }), // multipart: để fetch tự đặt boundary
        },
        body: form || (body ? JSON.stringify(body) : undefined),
        signal: AbortSignal.timeout(form ? 180000 : 20000),
      });
    } catch (e) {
      log.error('http', `✗ [r${rid}] ${method} /api${path} lỗi mạng sau ${Date.now() - t0}ms: ${e.message}`);
      throw e;
    }
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      log.error('http', `← [r${rid}] ${res.status} ${method} /api${path} (${Date.now() - t0}ms)`, { response: text });
      let msg = text;
      try { msg = JSON.parse(text).error_description || JSON.parse(text).error || text; } catch {}
      const err = new Error(`YouTrack ${res.status}: ${String(msg).slice(0, 300)}`);
      try { err.body = JSON.parse(text); } catch { /* không phải JSON */ }
      throw err;
    }
    const text = await res.text();
    log.info('http', `← [r${rid}] ${res.status} (${Date.now() - t0}ms, ${text.length} ký tự)`, text ? { response: text } : undefined);
    return text ? JSON.parse(text) : null; // một số API trả body rỗng
  }

  me() {
    return this.req('/users/me', { query: { fields: 'id,login,fullName,avatarUrl' } });
  }

  projects() {
    return this.req('/admin/projects', { query: { fields: 'id,name,shortName,archived', $top: 200 } });
  }

  // Thông tin quản lý dự án: mô tả, trưởng dự án, thành viên, bảng Agile và quyền của tài khoản trên từng dự án
  async projectsInfo() {
    const [ps, agiles, perms, me] = await Promise.all([
      this.req('/admin/projects', { query: { fields: 'id,name,shortName,description,archived,leader(id,login,fullName),team(users(id,login,fullName,avatarUrl),ownUsers(id))', $top: 200 } }),
      this.req('/agiles', { query: { fields: 'id,name,projects(shortName)', $top: 100 } }).catch(() => []),
      this.req('/permissions/cache', { query: { fields: 'permission(key),global,projects(shortName)', $top: 500 } }).catch(() => []),
      this.me(),
    ]);
    const short = k => String(k).replace(/^.*\./, '');
    const globalPerms = perms.filter(p => p.global).map(p => short(p.permission.key));
    return {
      me, canCreate: globalPerms.some(k => /project-create$/i.test(k)),
      projects: ps.map(p => ({
        id: p.id, name: p.name, shortName: p.shortName, description: p.description || '', archived: !!p.archived,
        leader: p.leader ? { login: p.leader.login, fullName: p.leader.fullName } : null,
        members: (p.team?.users || []).map(u => ({ own: (p.team.ownUsers || []).some(o => o.id === u.id), id: u.id, login: u.login, fullName: u.fullName, avatarUrl: u.avatarUrl || '' })),
        boards: agiles.filter(a => (a.projects || []).some(x => x.shortName === p.shortName)).map(a => ({ id: a.id, name: a.name })),
        perms: perms.filter(x => (x.projects || []).some(y => y.shortName === p.shortName)).map(x => short(x.permission.key)),
      })),
    };
  }

  // Đếm issue theo truy vấn (server tính bất đồng bộ: trả -1 cho tới khi xong)
  async countIssues(query) {
    for (let i = 0; i < 8; i++) {
      const r = await this.req('/issuesGetter/count', { method: 'POST', query: { fields: 'count' }, body: { query } });
      if (r.count >= 0) return r.count;
      await new Promise(r => setTimeout(r, 600));
    }
    return null;
  }

  // Tạo dự án mới (cần quyền tạo dự án); tài khoản hiện tại làm trưởng dự án
  async createProject({ name, shortName, description, template }) {
    const me = await this.me();
    const query = { fields: 'id,name,shortName' };
    if (template) query.template = template; // scrum | kanban; bỏ trống = dự án cơ bản
    return this.req('/admin/projects', { method: 'POST', query, body: { name, shortName, description: description || '', leader: { id: me.id } } });
  }

  // Đoạn trích comment mới nhất của task (cho nội dung thông báo)
  async lastCommentText(issueId) {
    const l = await this.req(`/issues/${encodeURIComponent(issueId)}/comments`, { query: { fields: 'created,text', $top: 100 } });
    const c = l.sort((a, b) => b.created - a.created)[0];
    return (c?.text || '').replace(/!\[[^\]]*\]\([^)]*\)/g, '[ảnh]').replace(/[*_`>#]/g, '').replace(/\s+/g, ' ').trim().slice(0, 140);
  }

  // Sửa dự án: chỉ gửi các trường có trong data (name, shortName, description, archived)
  updateProject(id, data) {
    const body = {};
    for (const k of ['name', 'shortName', 'description', 'archived']) if (data[k] !== undefined) body[k] = data[k];
    return this.req('/admin/projects/' + encodeURIComponent(id), { method: 'POST', query: { fields: 'id,name,shortName' }, body });
  }
  // Mẫu dự án của server (giống ô "Template" khi tạo dự án trên web)
  projectTemplates() {
    return this.req('/admin/projectTemplates', { query: { fields: '$type,id,name,description', $top: -1, listAll: true } });
  }
  // Trường Assignee của dự án + bundle người dùng của nó (web cũng thêm người vào đây để họ nhận được việc)
  async assigneeBundle(projectId) {
    const list = await this.req(`/admin/projects/${encodeURIComponent(projectId)}/customFields`, { query: { fields: 'id,field(name),bundle(id,$type)', $top: 100 } }).catch(() => []);
    const f = list.find(x => /^assignee$/i.test(x.field?.name || '') && x.bundle?.$type === 'UserBundle');
    return f ? `/admin/projects/${encodeURIComponent(projectId)}/fields/${f.id}/bundle/individuals` : null;
  }
  // Thêm vào team (POST team/ownUsers), rồi vào danh sách Assignee của dự án
  async addMember(projectId, userId) {
    await this.req(`/admin/projects/${encodeURIComponent(projectId)}/team/ownUsers`, { method: 'POST', query: { fields: 'id' }, body: { id: userId } });
    const path = await this.assigneeBundle(projectId);
    if (path) await this.req(path, { method: 'POST', query: { fields: 'id' }, body: { id: userId } }).catch(e => log.error('project', 'Thêm vào Assignee lỗi: ' + e.message));
  }
  async removeMember(projectId, userId) {
    await this.req(`/admin/projects/${encodeURIComponent(projectId)}/team/ownUsers/${encodeURIComponent(userId)}`, { method: 'DELETE' });
    const path = await this.assigneeBundle(projectId);
    if (path) await this.req(path + '/' + encodeURIComponent(userId), { method: 'DELETE' }).catch(() => {});
  }
  listUsers() {
    return this.req('/users', { query: { fields: 'id,login,fullName,banned', $top: 500 } });
  }

  normalize(i) {
    const cf = n => (i.customFields || []).find(f => f.name === n)?.value;
    const label = v => (v && typeof v === 'object' ? v.name || v.fullName || v.login || v.presentation : v);
    const due = cf(this.dueField);
    const est = cf('Estimation');
    const last = (i.comments || []).reduce((a, c) => (!a || c.created > a.at ? { at: c.created, login: c.author?.login } : a), null);
    return {
      id: i.id,
      key: i.idReadable,
      summary: i.summary,
      project: i.project?.shortName || '',
      projectName: i.project?.name || '',
      state: label((i.customFields || []).find(f => f.$type === 'StateIssueCustomField')?.value ?? cf(this.stateField)) || '',
      priority: label(cf('Priority')) || '',
      type: label(cf('Loại việc')) || '',
      estMin: est && typeof est === 'object' && est.minutes != null ? est.minutes : null,
      hasChildren: (i.links || []).some(l => l.direction === 'OUTWARD' && /subtask|parent/i.test(l.linkType?.name || '') && l.issues?.length > 0),
      parentKeys: (i.links || []).filter(l => l.direction === 'INWARD' && /subtask|parent/i.test(l.linkType?.name || '')).flatMap(l => (l.issues || []).map(x => x.idReadable).filter(Boolean)),
      due: typeof due === 'number' ? due : null,
      created: i.created,
      updated: i.updated,
      resolved: i.resolved || null,
      reporter: i.reporter?.fullName || i.reporter?.login || '',
      reporterLogin: i.reporter?.login || '',
      updater: i.updater?.fullName || i.updater?.login || '',
      updaterLogin: i.updater?.login || '',
      qaLogins: [].concat(cf('QA phụ trách') ?? []).filter(Boolean).map(u => u.login).filter(Boolean),
      qa: [].concat(cf('QA phụ trách') ?? []).filter(Boolean).map(u => u.fullName || u.login).join(', '),
      assignee: [].concat(cf('Assignee') ?? []).filter(Boolean).map(u => u.fullName || u.login).join(', '),
      assignees: [].concat(cf('Assignee') ?? []).filter(Boolean).map(u => ({ login: u.login || '', name: u.fullName || u.login || u.name || '', avatar: u.avatarUrl || '' })),
      severity: label(cf('Mức độ lỗi')) || '',
      env: label(cf('Môi trường lỗi')) || '',
      reopen: typeof cf('Số lần mở lại') === 'number' ? cf('Số lần mở lại') : 0,
      lastComment: last,
      url: `${this.baseUrl}/issue/${i.idReadable}`,
    };
  }

  // Truy vấn tùy ý theo cú pháp tìm kiếm của YouTrack
  async queryTasks(query) {
    const items = await this.req('/issues', { query: { query, fields: ISSUE_FIELDS, $top: 200 } });
    return items.map(i => this.normalize(i));
  }

  // Các bảng Agile dùng được: cột dựa trên field trạng thái và cấu hình còn hợp lệ
  async boards() {
    const list = await this.req('/agiles', {
      query: { fields: 'id,name,status(valid),projects(shortName),columnSettings(field(name,fieldType(id)),columns(ordinal,isResolved,fieldValues(name)))', $top: 100 },
    });
    return list
      .filter(b => b.status?.valid !== false && /^state/.test(b.columnSettings?.field?.fieldType?.id || 'state') && b.columnSettings?.columns?.length)
      .map(b => ({
        id: b.id, name: b.name, projects: (b.projects || []).map(p => p.shortName),
        columns: [...b.columnSettings.columns].sort((x, y) => x.ordinal - y.ordinal)
          .map(c => ({ states: (c.fieldValues || []).map(v => v.name), resolved: !!c.isResolved })).filter(c => c.states.length),
      }));
  }

  // Lịch sử thay đổi của task (YouTrack tự ghi), cũ trước mới sau; tối đa 200 dòng gần nhất
  async history(id) {
    const value = 'id,name,fullName,login,presentation,minutes,idReadable,summary';
    const list = await this.req(`/issues/${encodeURIComponent(id)}/activities`, {
      query: {
        categories: 'IssueCreatedCategory,CustomFieldCategory,SummaryCategory,DescriptionCategory,AttachmentsCategory,LinksCategory,ProjectCategory',
        reverse: true, $top: 200,
        fields: `id,timestamp,author(login,fullName),category(id),field(presentation,name,customField(fieldType(id))),added(${value}),removed(${value})`,
      },
    });
    return list.map(a => ({
      at: a.timestamp, author: a.author?.fullName || a.author?.login || '?', kind: (a.category?.id || '').replace(/Category$/, ''),
      field: a.field?.presentation || a.field?.name || '', type: a.field?.customField?.fieldType?.id || '', added: a.added, removed: a.removed,
    })).sort((x, y) => x.at - y.at);
  }

  // Đổi ảnh đại diện của chính mình: upload (ảnh đã nén, dạng data URI), Gravatar hoặc ảnh mặc định
  async setAvatar(userId, { kind, dataUri }) {
    let body;
    if (kind === 'upload') {
      if (!/^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(dataUri || '') || dataUri.length > 200 * 1024) throw new Error(tr('avatar.err.invalid'));
      body = { type: 'urlavatar', dataUri };
    } else if (kind === 'gravatar' || kind === 'default') body = { type: kind === 'default' ? 'defaultavatar' : 'gravatar' };
    else throw new Error(tr('avatar.err.invalid'));
    return this.req(`/users/${encodeURIComponent(userId)}/profiles/avatar`, { method: 'POST', query: { fields: 'type' }, body });
  }

  // Task cho bảng: mọi việc đang mở + việc xong trong `days` ngày qua, của các dự án đã chọn (rỗng = mọi dự án xem được)
  async boardTasks(projects = [], days = 7) {
    const PAGE = 200, MAX = 1000, scope = projects.length ? 'project: ' + projects.map(p => `{${p}}`).join(', ') + ' ' : '';
    const all = async query => {
      const out = [];
      for (let skip = 0; skip < MAX; skip += PAGE) {
        const page = await this.req('/issues', { query: { query: scope + query, fields: BOARD_FIELDS, $top: PAGE, $skip: skip } });
        out.push(...page);
        if (page.length < PAGE) break;
      }
      return out;
    };
    const since = Date.now() - days * 864e5;
    const [open, done] = await Promise.all([all('#Unresolved'), all(`#Resolved updated: {minus ${days}d} .. *`)]);
    const seen = new Set();
    return [...open, ...done.filter(i => i.resolved >= since)].filter(i => !seen.has(i.id) && seen.add(i.id)).map(i => {
      const kids = (i.links || []).filter(l => l.direction === 'OUTWARD' && /subtask|parent/i.test(l.linkType?.name || '')).flatMap(l => l.issues || []);
      return { ...this.normalize(i), kids: kids.length, kidsDone: kids.filter(k => k.resolved).length };
    });
  }

  myTasks() {
    return this.queryTasks('for: me #Unresolved');
  }

  // Các bundle State: [{name, resolved}] (cần quyền đọc cấu hình custom field)
  async stateValues() {
    const bundles = await this.req('/admin/customFieldSettings/bundles/state', { query: { fields: 'values(name,isResolved)', $top: 100 } });
    const map = new Map();
    for (const b of bundles) for (const v of b.values || []) map.set(v.name, map.get(v.name) || !!v.isResolved);
    return [...map].map(([name, resolved]) => ({ name, resolved }));
  }

  // Các trạng thái hợp lệ của riêng task này (bundle State của dự án chứa task), không phải gộp mọi dự án
  async issueStates(issueId) {
    const r = await this.req('/issues/' + encodeURIComponent(issueId), { query: { fields: 'customFields($type,name,projectCustomField(bundle(values(name))))' } });
    const f = (r.customFields || []).find(x => x.$type === 'StateIssueCustomField');
    return (f?.projectCustomField?.bundle?.values || []).map(v => v.name);
  }

  async states() {
    return (await this.stateValues()).map(v => v.name);
  }

  // Đánh dấu hoàn thành: dùng state chỉ định, nếu trống thì tự chọn state "đã giải quyết" (Done/Fixed/Closed…)
  async complete(issueId, preferred) {
    let target = (preferred || '').trim();
    if (!target) {
      const done = (await this.stateValues()).filter(v => v.resolved).map(v => v.name);
      target = ['Done', 'Fixed', 'Verified', 'Closed', 'Completed'].find(n => done.includes(n)) || done[0];
      if (!target) throw new Error(tr('error.noDoneState'));
    }
    return this.setState(issueId, target);
  }

  // Danh sách field kiểu ngày / ngày-giờ trong YouTrack (để gợi ý tên field hạn chót)
  async dateFields() {
    const f = await this.req('/admin/customFieldSettings/customFields', { query: { fields: 'name,fieldType(id)', $top: 200 } });
    return f.filter(x => ['date', 'date and time'].includes(x.fieldType?.id)).map(x => x.name);
  }

  command(issueId, query) {
    return this.req('/commands', { method: 'POST', body: { query, issues: [{ id: issueId }] } });
  }

  async customFieldInfo(issueId) {
    const i = await this.req(`/issues/${issueId}`, { query: { fields: 'customFields($type,name)' } });
    return i.customFields || [];
  }

  // Tên field State có thể khác nhau (vd. "Trạng thái") nên dò theo kiểu field. Ghi thẳng qua REST (lệnh theo tên field
  // dễ lỗi cú pháp với tên có dấu); nếu REST bị từ chối thì thử lệnh chỉ gồm giá trị.
  async setState(issueId, state) {
    const f = (await this.customFieldInfo(issueId)).find(c => c.$type === 'StateIssueCustomField');
    try {
      await this.req(`/issues/${issueId}`, {
        method: 'POST', query: { fields: 'id' },
        body: { customFields: [{ name: f?.name || this.stateField, $type: 'StateIssueCustomField', value: { name: state } }] },
      });
    } catch (e) {
      await this.command(issueId, `{${state}}`).catch(() => { throw e; });
    }
  }

  // Task đã tạo thì không rollback: nếu bước giao việc/đặt hạn lỗi, báo rõ mã task đã tạo.
  // Các custom field của dự án (giống form tạo task trên web): kiểu, danh sách giá trị, mặc định, bắt buộc hay không.
  // Ưu tiên API quản trị dự án; nếu tài khoản không có quyền (trả về rỗng) thì suy ra từ một task mẫu của dự án.
  async projectFields(projectId) {
    const PCF = 'condition(showForNullValue,field(field(name)),values(name)),canBeEmpty,defaultValues(name,login),field(name,fieldType(id)),bundle(values(name),aggregatedUsers(login,fullName))';
    let list = await this.req(`/admin/projects/${projectId}/customFields`, { query: { fields: 'ordinal,' + PCF, $top: 100 } }).catch(() => []);
    list = list.sort((a, b) => (a.ordinal ?? 0) - (b.ordinal ?? 0));
    if (!list.length) {
      const p = await this.req(`/admin/projects/${projectId}`, { query: { fields: 'shortName' } });
      const issues = await this.req('/issues', {
        query: { query: 'project: {' + p.shortName + '}', fields: 'customFields(projectCustomField(' + PCF + '))', $top: 1 },
      });
      list = (issues[0]?.customFields || []).map(c => c.projectCustomField).filter(Boolean);
      // Task mẫu chỉ có field hợp với Loại việc của nó (vd. task thường không có Mức độ lỗi/Môi trường lỗi/QA phụ trách của Bug),
      // nên luôn gộp thêm field dò từ draft qua mọi Loại việc/Trạng thái để form có đủ field.
      const have = new Set(list.map(f => f.field?.name));
      const extra = await this.fieldsFromDraft(projectId, PCF).catch(e => { log.warn('draft', 'Không dò được field từ draft: ' + e.message); return []; });
      list = list.concat(extra.filter(f => f.field?.name && !have.has(f.field.name)));
    }
    if (!list.length) list = await this.fieldsFromDraft(projectId, PCF);
    const out = [];
    for (const f of list) {
      const ft = f.field?.fieldType?.id || '';
      const base = ft.replace(/\[.\]$/, ''), multi = ft.endsWith('[*]');
      let kind;
      if (['enum', 'state', 'ownedField'].includes(base)) kind = 'select';
      else if (base === 'user') kind = 'user';
      else if (base === 'date') kind = 'date';
      else if (base === 'date and time') kind = 'datetime';
      else if (['integer', 'float'].includes(base)) kind = 'number';
      else if (['period', 'string', 'text'].includes(base)) kind = base;
      else continue; // version/build/group… chưa hỗ trợ
      const options = kind === 'user'
        ? (f.bundle?.aggregatedUsers || []).map(u => ({ value: u.login, label: `${u.fullName} (${u.login})` }))
        : (f.bundle?.values || []).map(v => ({ value: v.name, label: v.name }));
      const defaults = (f.defaultValues || []).map(v => v.login || v.name).filter(Boolean);
      // Điều kiện hiện field do quản trị dự án đặt (vd. Mức độ lỗi chỉ khi Loại việc = Bug), giống form trên web
      const c = f.condition, when = c?.field?.field?.name ? { field: c.field.field.name, values: (c.values || []).map(v => v.name), orEmpty: !!c.showForNullValue } : null;
      out.push({ name: f.field.name, ft, kind, multi, required: f.canBeEmpty === false, options, defaults, when });
    }
    return out;
  }

  // Chuyển giá trị nhập ở form sang cấu trúc custom field của REST API
  buildField({ name, ft, value }) {
    const base = ft.replace(/\[.\]$/, ''), multi = ft.endsWith('[*]');
    const pick = v => (base === 'user' ? { login: v } : { name: v });
    if (base === 'state') return { name, $type: 'StateIssueCustomField', value: pick(value) };
    if (['enum', 'ownedField', 'user'].includes(base)) {
      const T = { enum: 'Enum', ownedField: 'Owned', user: 'User' }[base];
      return { name, $type: `${multi ? 'Multi' : 'Single'}${T}IssueCustomField`, value: multi ? [].concat(value).map(pick) : pick(value) };
    }
    if (base === 'period') return { name, $type: 'PeriodIssueCustomField', value: { presentation: String(value) } };
    if (base === 'text') return { name, $type: 'TextIssueCustomField', value: { text: String(value) } };
    return { name, $type: 'SimpleIssueCustomField', value }; // date, date and time, integer, float, string
  }

  // Tải file đính kèm (ảnh…) kèm token, trả về data URL để hiện trong giao diện (CSP chỉ cho nguồn nội bộ + data:)
  async download(urlPath, maxBytes) {
    const u = new URL(urlPath, this.baseUrl + '/');
    if (u.origin !== new URL(this.baseUrl).origin) throw new Error('Chỉ tải file từ máy chủ YouTrack');
    const res = await fetch(u, { headers: { Authorization: `Bearer ${this.token}` }, signal: AbortSignal.timeout(30000) });
    log.info('http', `← file ${u.pathname} ${res.status}`);
    if (!res.ok) throw new Error('YouTrack ' + res.status);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > maxBytes) throw new Error('File quá lớn');
    const mime = (res.headers.get('content-type') || 'application/octet-stream').split(';')[0];
    return { buf, mime };
  }

  async fetchFile(urlPath) {
    const { buf, mime } = await this.download(urlPath, 15 * 1024 * 1024);
    if (!/^image\//.test(mime)) throw new Error('Không phải ảnh');
    return `data:${mime};base64,${buf.toString('base64')}`;
  }

  // Nội dung file văn bản để xem ngay trong app (UTF-8, hoặc UTF-16 có BOM như Notepad lưu)
  async fetchText(urlPath) {
    const { buf } = await this.download(urlPath, 1024 * 1024);
    const enc = buf[0] === 0xff && buf[1] === 0xfe ? 'utf-16le' : buf[0] === 0xfe && buf[1] === 0xff ? 'utf-16be' : 'utf-8';
    return new TextDecoder(enc).decode(buf);
  }

  // Đính kèm file vào task (multipart/form-data)
  uploadAttachment(issueId, { name, type, data }) {
    const form = new FormData();
    form.append('file', new Blob([data], { type: type || 'application/octet-stream' }), name);
    return this.req(`/issues/${issueId}/attachments`, { method: 'POST', query: { fields: 'id,name' }, form });
  }

  async createTask({ projectId, summary, description, fields = [], assignMe = false, parentKey = '', files = [] }) {
    log.info('createTask', 'Bước 1/4: tạo task', { projectId, summary, fields: fields.map(f => `${f.name}=${JSON.stringify(f.value)}`), assignMe, parentKey, files: files.map(f => f.name) });
    const customFields = fields.filter(f => f.value != null && f.value !== '' && !(Array.isArray(f.value) && !f.value.length)).map(f => this.buildField(f));
    const issue = await this.req('/issues', {
      method: 'POST',
      query: { fields: 'id,idReadable' },
      body: { project: { id: projectId }, summary, description: description || '', customFields },
    });
    // Task đã tạo thì không rollback: các bước sau lỗi thì gom lại và báo rõ mã task đã tạo
    log.info('createTask', 'Đã tạo ' + issue.idReadable);
    const problems = [];
    if (assignMe) log.info('createTask', 'Bước 2/4: giao cho tôi');
    if (assignMe) try { await this.command(issue.id, 'for me'); } catch (e) { problems.push(tr('error.assign', e.message)); }
    log.info('createTask', 'Bước 3/4: gắn việc cha / Bước 4/4: đính kèm file');
    if (parentKey) try { await this.command(issue.id, 'subtask of ' + parentKey); } catch (e) { problems.push(tr('error.parent', parentKey, e.message)); }
    for (const f of files) try { await this.uploadAttachment(issue.id, f); } catch (e) { problems.push(tr('error.upload', f.name, e.message)); }
    if (problems.length) log.error('createTask', 'Các bước sau khi tạo bị lỗi', { key: issue.idReadable, problems });
    else log.info('createTask', 'Hoàn tất ' + issue.idReadable);
    if (problems.length) throw Object.assign(new Error(tr('error.createdBut', issue.idReadable, problems.join('; '))), { issue }); // task đã tạo: nơi gọi vẫn hẹn giờ được
    return issue;
  }

  // Dự án chưa có task nào để lấy mẫu: dùng draft tạm. Workflow chỉ hiện field hợp với Loại việc/Trạng thái hiện tại
  // (vd. Mức độ lỗi chỉ khi là Bug), nên thử lần lượt từng Loại việc và Trạng thái rồi gộp lại để form có đủ field.
  async fieldsFromDraft(projectId, PCF) {
    const hit = draftFieldsCache.get(projectId);
    if (hit && Date.now() - hit.at < 10 * 60e3) return hit.list;
    const FIELDS = 'id,customFields(name,value(name,login),projectCustomField(' + PCF + '))';
    const d = await this.req('/users/me/drafts', { method: 'POST', body: { project: { id: projectId } }, query: { fields: FIELDS } });
    const byName = new Map();
    const take = (draft, first) => {
      for (const c of draft.customFields || []) {
        if (!c.projectCustomField || byName.has(c.name)) continue;
        const v = [].concat(c.value ?? []).filter(Boolean);
        byName.set(c.name, { ...c.projectCustomField, defaultValues: first && v.length ? v : c.projectCustomField.defaultValues });
      }
    };
    try {
      take(d, true);
      const optionsOf = n => (byName.get(n)?.bundle?.values || []).map(v => v.name);
      const stateName = [...byName.values()].find(f => f.field?.fieldType?.id === 'state[1]')?.field.name;
      const tries = [
        ...optionsOf('Loại việc').map(v => ['Loại việc', 'SingleEnumIssueCustomField', v]),
        ...(stateName ? optionsOf(stateName).map(v => [stateName, 'StateIssueCustomField', v]) : []),
      ];
      for (const [name, $type, value] of tries) {
        try {
          const r = await this.req('/issues/' + d.id, { method: 'POST', query: { fields: FIELDS }, body: { customFields: [{ name, $type, value: { name: value } }] } });
          take(r, false);
        } catch (e) { log.warn('draft', `Không thử được ${name}=${value}: ${e.message}`); }
      }
    } finally { if (d?.id) await this.req('/issues/' + d.id, { method: 'DELETE' }).catch(() => {}); }
    const list = [...byName.values()];
    draftFieldsCache.set(projectId, { at: Date.now(), list });
    return list;
  }

  // Đồng bộ field bắt buộc "thật" từ server (giống web): với mỗi Loại việc, tạo draft tạm rồi thử commit khi chưa có tiêu đề.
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
      return out.map(x => x.replace(/\.$/, '')).filter(Boolean);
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
            const m = /còn thiếu:\s*([\s\S]*)$/i.exec(j.error_description || '');
            if (m) for (const item of splitTop(m[1])) { const f = byName(item); if (f) { if (!fields.includes(f.name)) fields.push(f.name); } else notes.push(item); }
            else if (j.error_description) log.info('requirements', 'Lỗi không phân tích được: ' + j.error_description);
            break;
          }
        }
      } catch (e) { log.warn('requirements', `Dò loại "${type}" lỗi: ${e.message}`); }
      finally { await this.req('/issues/' + d.id, { method: 'DELETE' }).catch(() => {}); }
      map[type] = { fields, notes };
    }
    log.info('requirements', 'Yêu cầu bắt buộc theo server', map);
    requirementsCache.set(projectId, { at: Date.now(), map });
    return map;
  }

  // Mô tả mẫu của dự án: giống web, tạo một draft rỗng (workflow của công ty tự điền mô tả/field mặc định), đọc rồi xóa draft đó.
  async draftTemplate(projectId) {
    const d = await this.req('/users/me/drafts', {
      method: 'POST', query: { fields: 'id,description' }, body: { project: { id: projectId } },
    });
    try { return d.description || ''; }
    finally { if (d?.id) await this.req('/issues/' + d.id, { method: 'DELETE' }).catch(e => log.error('draft', 'Không xóa được draft tạm ' + d.id + ': ' + e.message)); }
  }

  // Đặt/xóa hạn bằng cách ghi thẳng custom field qua REST. Field kiểu 'date' lưu 00:00 UTC; kiểu 'date and time' lưu giờ làm việc cuối ngày.
  // Nếu REST bị từ chối thì thử lại bằng lệnh (tên field có dấu cách bắt buộc đặt trong {}).
  async setDue(issueId, dateStr) {
    const info = (await this.customFieldInfo(issueId)).find(c => c.name === this.dueField);
    if (!info) throw new Error(tr('error.noDueField', this.dueField));
    let value = null;
    if (typeof dateStr === 'number') { // mốc thời gian cụ thể (ms)
      const d = new Date(dateStr);
      value = info.$type === 'DateIssueCustomField' ? Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) : dateStr;
    } else if (dateStr) {
      if (info.$type === 'DateIssueCustomField') value = Date.parse(dateStr + 'T00:00:00Z');
      else {
        const [y, m, d] = dateStr.split('-').map(Number), [h, mi] = this.dueTime.split(':').map(Number);
        value = new Date(y, m - 1, d, h, mi).getTime();
      }
    }
    try {
      await this.req(`/issues/${issueId}`, {
        method: 'POST', query: { fields: 'id' },
        body: { customFields: [{ name: this.dueField, $type: info.$type, value }] },
      });
    } catch (e) {
      await this.command(issueId, typeof dateStr === 'string' ? `{${this.dueField}} ${dateStr}` : `remove {${this.dueField}}`).catch(() => { throw e; });
    }
  }

  detail(id) {
    return this.req(`/issues/${id}`, {
      query: {
        fields:
          'id,idReadable,summary,description,created,updated,resolved,reporter(fullName),project(name),' +
          'customFields($type,name,value(name,fullName,login,avatarUrl,presentation,minutes),projectCustomField(field(fieldType(id)))),' +
          'attachments(id,name,url,mimeType),' +
          'comments(id,text,created,updated,deleted,author(fullName,login,avatarUrl),attachments(id,name,url,mimeType),reactions(id,reaction,author(login,fullName))),' +
          'links(direction,linkType(name,sourceToTarget,targetToSource),issues(id,idReadable,summary,resolved))',
      },
    });
  }

  addComment(id, text) {
    return this.req(`/issues/${id}/comments`, { method: 'POST', query: { fields: 'id' }, body: { text } });
  }

  updateComment(id, cid, text) {
    return this.req(`/issues/${id}/comments/${cid}`, { method: 'POST', query: { fields: 'id' }, body: { text } });
  }

  async deleteComment(id, cid) {
    try { return await this.req(`/issues/${id}/comments/${cid}`, { method: 'DELETE' }); }
    catch (e) {
      // Một số tài khoản không có quyền DELETE nhưng vẫn được "xóa mềm" (deleted=true) như giao diện web
      try { return await this.req(`/issues/${id}/comments/${cid}`, { method: 'POST', query: { fields: 'id,deleted' }, body: { deleted: true } }); }
      catch { throw e; }
    }
  }

  addReaction(id, cid, reaction) {
    return this.req(`/issues/${id}/comments/${cid}/reactions`, { method: 'POST', query: { fields: 'id,reaction' }, body: { reaction } });
  }

  removeReaction(id, cid, rid) {
    return this.req(`/issues/${id}/comments/${cid}/reactions/${rid}`, { method: 'DELETE' });
  }
}

// Field kiểu date lưu mốc 00:00 UTC -> hạn chót = cuối ngày đó theo giờ máy.
// Field kiểu date-time (có giờ) -> hạn chót chính là thời điểm đó.
function deadlineOf(dueMs) {
  if (dueMs % 864e5 !== 0) return dueMs;
  const d = new Date(dueMs);
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 23, 59, 59).getTime();
}

module.exports = { YouTrack, deadlineOf };
