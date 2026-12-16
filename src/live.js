// Cập nhật tức thì giống giao diện web YouTrack: đăng ký danh sách task qua SSE (api/eventSourceBus).
// Máy chủ đẩy sự kiện ngay khi task trong danh sách bị sửa; có sự kiện thì gọi onChange (đã gộp trong vài giây).
const log = require('./logger');

class Live {
  constructor({ getClient, getIds, onChange, onState = () => {}, debounceMs = 2000 }) {
    Object.assign(this, { getClient, getIds, onChange, onState, debounceMs });
    this.ids = '';
    this.ctrl = null;
    this.timer = null;
    this.retry = 0;
    this.stopped = true;
  }

  // gọi sau mỗi lần làm mới: nếu danh sách task đổi thì đăng ký lại cho khớp
  sync() {
    const ids = this.getIds().sort().join(',');
    if (this.stopped) return this.start();
    if (ids !== this.ids) this.restart();
  }
  start() { this.stopped = false; this.run(); }
  stop() { this.stopped = true; this.abort(); clearTimeout(this.timer); clearTimeout(this.reconnect); }
  restart() { this.quick = true; this.abort(); }
  abort() { try { this.ctrl?.abort(); } catch { /* đã đóng */ } }

  async run() {
    if (this.stopped || this.running) return;
    this.running = true;
    const ctrl = this.ctrl = new AbortController();
    let ping;
    try {
      const c = this.getClient();
      if (!c.baseUrl || !c.token) throw new Error('chưa cấu hình');
      const ids = this.getIds();
      this.ids = [...ids].sort().join(',');
      const H = { Authorization: 'Bearer ' + c.token, Accept: 'application/json', 'Content-Type': 'application/json' };
      const sub = await fetch(c.baseUrl + '/api/issueListSubscription?fields=ticket', {
        method: 'POST', headers: H, signal: ctrl.signal,
        body: JSON.stringify({ query: 'for: me or reporter: me or {QA phụ trách}: me', issues: ids.map(id => ({ id, matches: true })), subscribe: true }),
      });
      if (!sub.ok) throw new Error('subscribe ' + sub.status);
      const { ticket } = await sub.json();
      const fields = 'issue(id,idReadable,updated),added,removed';
      const res = await fetch(`${c.baseUrl}/api/eventSourceBus?ticket=${encodeURIComponent(ticket)}&fields=${encodeURIComponent(fields)}`, {
        headers: { Authorization: 'Bearer ' + c.token, Accept: 'text/event-stream' }, signal: ctrl.signal,
      });
      if (!res.ok) throw new Error('sse ' + res.status);
      log.info('sse', `Đã kết nối SSE, theo dõi ${ids.length} task`);
      this.onState(true);
      this.retry = 0;
      // máy chủ ping mỗi ~30 giây; im lặng quá 75 giây thì coi như đứt và kết nối lại
      const arm = () => { clearTimeout(ping); ping = setTimeout(() => ctrl.abort(), 75e3); };
      arm();
      const rd = res.body.getReader(), dec = new TextDecoder();
      for (;;) {
        const { value, done } = await rd.read();
        if (done) break;
        arm();
        const text = dec.decode(value);
        log.info('sse', 'Nhận dữ liệu', { raw: text });
        if (/data:/.test(text.replace(/event: ping\ndata:[^\n]*\n\n/g, ''))) this.bump();
      }
    } catch (e) { log.info('sse', 'SSE ngắt/lỗi: ' + (e.message || e) + ' → sẽ kết nối lại'); }
    clearTimeout(ping);
    this.running = false;
    this.onState(false);
    if (this.stopped) return;
    const wait = this.quick ? 300 : Math.min(60e3, 2e3 * 2 ** this.retry++);
    this.quick = false;
    this.reconnect = setTimeout(() => this.run(), wait);
  }

  bump() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.onChange(), this.debounceMs);
  }
}
module.exports = { Live };
