window.alertApi = {
  _cb: null, onAlerts(cb) { this._cb = cb; setTimeout(() => cb({ snoozeMinutes: 30, alerts: [
    { id: 1, snoozable: true, title: '1 task đã quá hạn, 1 sắp đến hạn', body: 'WEB-12: Sửa lỗi đăng nhập (quá hạn 2 ngày)\nWEB-15: Báo cáo doanh thu (còn 11h58)',
      items: [{ id: '1', key: 'WEB-12', summary: 'Sửa lỗi đăng nhập trên Safari' }, { id: '2', key: 'WEB-15', summary: 'Thêm trang báo cáo doanh thu' }] },
    { id: 2, snoozable: false, title: 'Bạn vừa được giao task mới', body: 'APP-20: Fix crash', items: [{ id: '3', key: 'APP-20', summary: 'Fix crash' }] },
  ] }), 0); },
  act(p) { (window.__acts = window.__acts || []).push(p); return Promise.resolve(); },
  resize(h) { window.__h = h; },
};
