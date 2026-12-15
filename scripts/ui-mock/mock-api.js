// Giả lập window.api (preload) bằng dữ liệu trong bộ nhớ để thử giao diện trên trình duyệt thường.
(() => {
  const day = 864e5, now = Date.now();
  const utc = off => { const d = new Date(now + off * day); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()); };
  let tasks = [
    { id: '1', key: 'WEB-12', summary: 'Sửa lỗi đăng nhập trên Safari', project: 'WEB', projectName: 'Website', state: 'In Progress', priority: 'Major', due: utc(-2), updated: now - 3 * day, url: 'https://x/issue/WEB-12' },
    { id: '2', key: 'WEB-15', summary: 'Thêm trang báo cáo doanh thu', project: 'WEB', projectName: 'Website', state: 'Open', priority: 'Normal', due: utc(0), updated: now, url: 'https://x/issue/WEB-15' },
    { id: '3', key: 'APP-7', summary: 'Tối ưu thời gian khởi động app', project: 'APP', projectName: 'Mobile App', state: 'To Do', priority: 'Minor', due: utc(5), updated: now, url: 'https://x/issue/APP-7' },
    { id: '4', key: 'APP-9', summary: 'Viết tài liệu API', project: 'APP', projectName: 'Mobile App', state: 'Open', priority: 'Normal', due: null, updated: now, url: 'https://x/issue/APP-9' },
  ];
  let settings = { baseUrl: 'https://demo.youtrack.cloud', hasToken: true, dueField: 'Due Date', stateField: 'State', doneCommand: 'State Done',
    checkMinutes: 15, workStart: '09:00', workEnd: '18:00', warnHours: 24, remindMinutes: 120, snoozeMinutes: 30, notifyNoTask: true, notifyDue: true,
    notifyEvents: true, notifyBriefing: true, summaryTime: '17:30', notifyStale: true, staleDays: 2, inProgressStates: 'In Progress', notifyWorklog: false,
    worklogTime: '17:00', minLogMinutes: 1, popupAlerts: true, autoStart: false, savedQueries: [] };
  let timer = null, listeners = [];
  const log = (...a) => (window.__calls = window.__calls || []).push(a);
  const cache = () => ({ tasks: tasks.filter(t => !t.resolved), error: null, at: Date.now() });
  const emit = () => listeners.forEach(f => f(cache()));
  const T = id => tasks.find(t => t.id === id);
  window.api = {
    getSettings: async () => settings,
    saveSettings: async s => { log('saveSettings', s); settings = { ...settings, ...s }; return settings; },
    testConnection: async () => 'Kết nối thành công: Demo User (demo)',
    getTasks: async () => cache(),
    refresh: async () => cache(),
    queryTasks: async q => { log('query', q); return q.includes('reporter') ? [{ id: '9', key: 'WEB-1', summary: 'Task tôi báo cáo', project: 'WEB', projectName: 'Website', state: 'Open', priority: '', due: null, updated: now, url: 'u' }] : []; },
    markDone: async id => { log('done', id); T(id).resolved = Date.now(); return cache(); },
    setDue: async (id, d) => { log('due', id, d); T(id).due = d ? Date.parse(d) : null; return cache(); },
    setState: async (id, s) => { log('state', id, s); T(id).state = s; return cache(); },
    createTask: async d => { log('create', d); return cache(); },
    taskDetail: async id => ({ idReadable: T(id).key, reporter: { fullName: 'Sếp A' }, description: 'Mô tả chi tiết của task ' + T(id).key,
      customFields: [{ name: 'State', value: { name: T(id).state } }, { name: 'Priority', value: { name: T(id).priority } }],
      comments: [{ id: 'c1', text: 'Nhớ test trên iOS nữa nhé', created: now - day, author: { fullName: 'Sếp A' } }] }),
    addComment: async (id, t) => { log('comment', id, t); },
    addWork: async (id, w) => { log('work', id, w); },
    listProjects: async () => [{ id: 'p1', name: 'Website', shortName: 'WEB' }, { id: 'p2', name: 'Mobile App', shortName: 'APP' }],
    listStates: async () => ['Open', 'To Do', 'In Progress', 'Review', 'Done'],
    openUrl: async u => log('openUrl', u),
    timerGet: async () => timer,
    timerStart: async t => { if (timer) throw new Error('Đang bấm giờ cho ' + timer.key); timer = { ...t, startedAt: Date.now() - 5 * 60e3 }; return timer; },
    timerStop: async b => { log('timerStop', b); timer = null; },
    onTasks: cb => listeners.push(cb),
  };
})();
