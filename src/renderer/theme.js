// Áp dụng giao diện (dùng chung cho cửa sổ chính và popup cảnh báo)
const Theme = (() => {
  const ACCENTS = { blue: '#2563eb', violet: '#7c3aed', green: '#16a34a', orange: '#ea580c', pink: '#db2777', teal: '#0d9488' };
  const FONTS = { // [tên hiển thị hoặc key trong locales, font-family]
    system: ['font.system', '"Segoe UI",system-ui,-apple-system,sans-serif'],
    arial: ['Arial', 'Arial,Helvetica,sans-serif'],
    tahoma: ['Tahoma', 'Tahoma,Verdana,sans-serif'],
    verdana: ['Verdana', 'Verdana,Geneva,sans-serif'],
    calibri: ['Calibri', 'Calibri,"Segoe UI",sans-serif'],
    times: ['font.times', '"Times New Roman",Times,serif'],
    mono: ['font.mono', 'Consolas,"Cascadia Mono","Courier New",monospace'],
  };
  const DEFAULTS = { theme: 'system', accent: 'blue', font: 'system', fontSize: 14, compact: false };
  const mq = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : null;
  let cur = { ...DEFAULTS };

  function apply(ui) {
    cur = { ...DEFAULTS, ...(ui || {}) };
    const root = document.documentElement;
    const t = cur.theme === 'system' ? (mq && mq.matches ? 'dark' : 'light') : cur.theme;
    root.dataset.theme = t;
    root.style.setProperty('--pri', ACCENTS[cur.accent] || ACCENTS.blue);
    root.style.setProperty('--font', (FONTS[cur.font] || FONTS.system)[1]);
    root.style.setProperty('--fs', Math.min(20, Math.max(11, Number(cur.fontSize) || 14)) + 'px');
    document.body && document.body.classList.toggle('compact', !!cur.compact);
    if (!document.body) document.addEventListener('DOMContentLoaded', () => document.body.classList.toggle('compact', !!cur.compact), { once: true });
  }
  if (mq) mq.addEventListener('change', () => cur.theme === 'system' && apply(cur));
  return { apply, ACCENTS, FONTS, DEFAULTS, get: () => ({ ...cur }) };
})();
