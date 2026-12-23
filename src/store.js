// Lưu cấu hình vào userData/config.json; token được mã hóa bằng DPAPI (safeStorage) của Windows.
const { app, safeStorage } = require('electron');
const fs = require('fs');
const path = require('path');

const DEFAULTS = {
  baseUrl: '',
  tokenEnc: '',
  dueField: 'Hạn',
  doneState: '', // trống = tự chọn state 'đã giải quyết'
  checkMinutes: 15,
  workStart: '09:00',
  workEnd: '18:00',
  warnHours: 24,
  remindMinutes: 120,
  notifyNoTask: true,
  notifyDue: true,
  autoStart: false,
  v2: false,
  ui: { theme: 'system', accent: 'blue', font: 'system', fontSize: 14, compact: false, lang: 'vi' }, // giao diện; lang: vi | en
  autoUpdate: true, // tự kiểm tra bản mới
  autoCleanup: true, // tự dọn log/cache cũ để dữ liệu không phình to
  cacheLimitMB: 150, // cache Chromium vượt mức này thì tự xóa
  debugLog: false, // ghi log chi tiết (bước thực hiện, request/response) để dò lỗi
  stateField: 'State',
  snoozeMinutes: 30,
  notifyEvents: true, // bật/tắt toàn bộ nhóm thông báo sự kiện bên dưới
  notifyNewTask: true, // được giao việc mới
  notifyBug: true, // có bug mới được giao (Tester log bug)
  notifyState: true, // việc của mình bị đổi trạng thái
  notifyStateMine: true, // …với việc giao cho mình
  notifyStateReporter: true, // …với việc mình báo cáo
  notifyStateQA: true, // …với việc mình là QA phụ trách
  notifyStateList: [], // chỉ báo khi chuyển sang các trạng thái này; để trống = mọi trạng thái
  notifyTesting: true, // việc chuyển sang Testing mà mình là QA phụ trách
  notifyReopen: true, // việc bị mở lại (Reopened)
  notifyDueChange: true, // hạn bị người khác đổi
  notifyComment: true, // comment mới / được @mention
  notifyCommentReporter: true, // …cả ở việc mình báo cáo
  notifyCommentQA: true, // …cả ở việc mình là QA phụ trách
  eventsOnlyWorkHours: true, // sự kiện xảy ra ngoài giờ làm việc thì gom lại, báo vào đầu giờ làm việc kế tiếp
  notifyBriefing: true,
  summaryTime: '17:00',
  notifyStale: false,
  // Quy định Bộ phận Kỹ thuật
  kiTypes: 'Task, Feature, User Story, Bug',
  holdStates: 'On Hold',
  checkTimes: '09:00, 14:00',
  preCheckMinutes: 45,
  warnWorkHours: 8,
  notifyLastCall: true, // nhắc lần cuối khi sắp hết hạn
  lastCallMinutes: 30, // …còn dưới bấy nhiêu phút làm việc
  leave: [],
  staleDays: 2,
  inProgressStates: 'In Progress',
  savedQueries: [],
};

const file = () => path.join(app.getPath('userData'), 'config.json');

function load() {
  try {
    const c = { ...DEFAULTS, ...JSON.parse(fs.readFileSync(file(), 'utf8')) };
    c.ui = { ...DEFAULTS.ui, ...c.ui }; // cấu hình cũ chưa có lang thì lấy mặc định (vi)
    if (c.summaryTime > '17:15') c.summaryTime = '17:00'; // giờ làm việc kết thúc 17h30
    if (!c.v2) { c.v2 = true; c.checkMinutes = Math.min(c.checkMinutes, 5); } // kiểm tra sự kiện (bug mới, việc mới…) mỗi 5 phút
    return c;
  } catch {
    return { ...DEFAULTS };
  }
}

function save(cfg) {
  fs.mkdirSync(path.dirname(file()), { recursive: true });
  fs.writeFileSync(file(), JSON.stringify(cfg, null, 2));
}

function getToken(cfg) {
  if (!cfg.tokenEnc) return '';
  try {
    return safeStorage.decryptString(Buffer.from(cfg.tokenEnc, 'base64'));
  } catch {
    return '';
  }
}

function setToken(cfg, token) {
  cfg.tokenEnc = token ? safeStorage.encryptString(token).toString('base64') : '';
}

module.exports = { DEFAULTS, load, save, getToken, setToken };
