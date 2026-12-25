// Bộ soạn thảo dạng "edit" (Visual / Markdown) cho mô tả và comment, + hiển thị Markdown an toàn + chọn emoji.
// YouTrack lưu mô tả/comment dạng Markdown nên Visual <-> Markdown được chuyển đổi qua lại.
const Ed = (() => {
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const { tr } = I18n;
  const EMOJIS = ['👍', '👎', '😀', '😄', '🎉', '❤️', '👀', '🙏', '😕', '🚀', '✅', '🔥', '💯', '🤔', '😢', '😡'];

  // ---------- Markdown -> HTML (mọi thứ đều được escape trước, chỉ cho phép link http/https/mailto) ----------
  function inline(src) {
    const codes = [];
    let s = String(src).replace(/`([^`\n]+)`/g, (_, c) => { codes.push(c); return '\u0000' + (codes.length - 1) + '\u0000'; });
    s = esc(s);
    // ảnh: ![mô tả](tên-file-đính-kèm){width=70%} — nạp ảnh thật ở hydrate()
    s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)\)(?:\{width=(\d{1,4}(?:%|px)?)\})?/g, (_, alt, src, w) =>
      '<img class="md-img" alt="' + alt + '" data-src="' + src + '"' + (w ? ' data-w="' + w + '"' : '') + '>');
    s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+)\)/g, '<a href="$2">$1</a>');
    // link tới file đính kèm: [tên](tên-file.md) — bấm để mở (app.js tìm đúng file theo tên)
    s = s.replace(/\[([^\]]+)\]\(([^)\s:\/#]+\.[A-Za-z0-9]{1,8})\)/g, '<a class="md-file" href="#" data-file="$2">$1</a>');
    s = s.replace(/&lt;(https?:\/\/[^\s&]+)&gt;/g, '<a href="$1">$1</a>');
    s = s.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2">$2</a>');
    s = s.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>').replace(/__([^_\n]+)__/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');
    s = s.replace(/~~([^~\n]+)~~/g, '<s>$1</s>');
    s = s.replace(/(^|[\s(>])@([\w.-]+)/g, '$1<span class="mention">@$2</span>');
    return s.replace(/\u0000(\d+)\u0000/g, (_, i) => '<code>' + esc(codes[i]) + '</code>');
  }

  // Bảng và danh sách lồng nhau chỉ dùng cho khung xem file .md: bộ soạn thảo chưa chuyển ngược được hai thứ này về Markdown
  const cellsOf = l => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, '|'));
  const isTableRule = l => /\|/.test(l || '') && cellsOf(l).every(c => /^:?-+:?$/.test(c));
  function tableHtml(head, rule, rows) {
    const align = cellsOf(rule).map(c => (/^:-+:$/.test(c) ? 'center' : /-:$/.test(c) ? 'right' : ''));
    const row = (l, tag) => { const c = cellsOf(l); return '<tr>' + align.map((a, n) => `<${tag}${a ? ' style="text-align:' + a + '"' : ''}>${inline(c[n] || '')}</${tag}>`).join('') + '</tr>'; };
    return '<table><thead>' + row(head, 'th') + '</thead><tbody>' + rows.map(r => row(r, 'td')).join('') + '</tbody></table>';
  }
  function nestedList(lines) {
    let out = '';
    const open = []; // các cấp đang mở: { indent, tag }
    for (const line of lines) {
      const m = /^(\s*)([-*+]|\d+\.)\s?(.*)/.exec(line);
      if (!m) { out += '<br>' + inline(line.trim()); continue; } // dòng viết tiếp của mục phía trên
      const indent = m[1].replace(/\t/g, '    ').length, tag = /\d/.test(m[2]) ? 'ol' : 'ul';
      while (open.length && indent < open[open.length - 1].indent) out += '</li></' + open.pop().tag + '>';
      const top = open[open.length - 1];
      if (!top || indent > top.indent) { open.push({ indent, tag }); out += '<' + tag + '>'; } else out += '</li>';
      out += '<li>' + inline(m[3].replace(/^\[ \]\s/, '☐ ').replace(/^\[[xX]\]\s/, '☑ '));
    }
    while (open.length) out += '</li></' + open.pop().tag + '>';
    return out;
  }

  function mdToHtml(md, full = false) {
    const lines = String(md || '').replace(/\r\n?/g, '\n').split('\n');
    const isList = l => /^\s*([-*+]|\d+\.)\s/.test(l + ' ');
    let out = '', i = 0, m;
    while (i < lines.length) {
      const l = lines[i];
      const fence = full ? /^\s*(```|~~~)/ : /^```/;
      if (fence.test(l)) {
        const buf = [];
        for (i++; i < lines.length && !fence.test(lines[i]); i++) buf.push(lines[i]);
        i++;
        out += '<pre><code>' + esc(buf.join('\n')) + '</code></pre>';
      } else if (!l.trim()) i++;
      else if (full && l.includes('|') && isTableRule(lines[i + 1])) {
        const rows = [], rule = lines[i + 1];
        for (i += 2; i < lines.length && lines[i].includes('|') && lines[i].trim(); i++) rows.push(lines[i]);
        out += tableHtml(l, rule, rows);
      }
      else if ((m = /^(#{1,6})\s+(.*)/.exec(l))) { out += `<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`; i++; }
      else if (/^\s*>/.test(l)) {
        const buf = [];
        for (; i < lines.length && /^\s*>/.test(lines[i]); i++) buf.push(lines[i].replace(/^\s*>\s?/, ''));
        out += '<blockquote>' + mdToHtml(buf.join('\n'), full) + '</blockquote>';
      } else if (full && isList(l) && !/^(\*{3,}|-{3,})\s*$/.test(l)) {
        const buf = [];
        for (; i < lines.length && (isList(lines[i]) || (/^\s{2,}\S/.test(lines[i]) && !fence.test(lines[i]))); i++) buf.push(lines[i]);
        out += nestedList(buf);
      } else if (isList(l)) {
        const ordered = /^\s*\d+\./.test(l), items = [];
        for (; i < lines.length && isList(lines[i]); i++) items.push(lines[i].replace(/^\s*([-*+]|\d+\.)\s?/, ''));
        const tag = ordered ? 'ol' : 'ul';
        out += `<${tag}>` + items.map(x => '<li>' + (inline(x) || '<br>') + '</li>').join('') + `</${tag}>`; // mục trống vẫn có dấu chấm và đặt con trỏ được
      } else if (/^(-{3,}|\*{3,})\s*$/.test(l)) { out += '<hr>'; i++; }
      else {
        const buf = [];
        for (; i < lines.length && lines[i].trim() && !fence.test(lines[i]) && !/^#{1,6}\s|^\s*>/.test(lines[i]) && !isList(lines[i]) && !(full && buf.length && isTableRule(lines[i + 1])); i++) buf.push(lines[i]);
        out += '<p>' + buf.map(inline).join('<br>') + '</p>';
      }
    }
    return out;
  }

  // ---------- HTML (contenteditable) -> Markdown ----------
  const BLOCK = new Set(['p', 'div', 'ul', 'ol', 'blockquote', 'pre', 'h1', 'h2', 'h3', 'h4', 'hr']);
  function nodeInline(c) {
    if (c.nodeType === 3) return c.nodeValue.replace(/ /g, ' ');
    if (c.nodeType !== 1) return '';
    const t = c.tagName.toLowerCase(), inner = () => [...c.childNodes].map(nodeInline).join('');
    // Dấu cách ở mép phải nằm NGOÀI cặp dấu: YouTrack không nhận "**Mục tiêu: **abc" là chữ đậm. Tương tự, dấu đóng đứng sau
    // dấu câu mà dính liền chữ ("**Mục tiêu:**abc") cũng không được nhận, nên chèn thêm một dấu cách.
    const wrap = mark => {
      const [, pre, x, post] = /^(\s*)([\s\S]*?)(\s*)$/.exec(inner());
      if (!x) return pre + post;
      const glued = !post && /[^\p{L}\p{N}\s]$/u.test(x) && /^[\p{L}\p{N}]/u.test(c.nextSibling?.textContent || '');
      return pre + mark + x + mark + (glued ? ' ' : post);
    };
    switch (t) {
      case 'strong': case 'b': return wrap('**');
      case 'em': case 'i': return wrap('*');
      case 's': case 'strike': case 'del': return wrap('~~');
      case 'code': return '`' + c.textContent + '`';
      case 'a': if (c.getAttribute('data-file')) return `[${inner()}](${c.getAttribute('data-file')})`;
        return c.getAttribute('href') ? `[${inner()}](${c.getAttribute('href')})` : inner();
      case 'br': return '  \n';
      case 'img': { const src = c.getAttribute('data-src'); return src ? `![${c.getAttribute('alt') || ''}](${src})${c.getAttribute('data-w') ? '{width=' + c.getAttribute('data-w') + '}' : ''}` : ''; }
      default: return inner();
    }
  }
  function blocks(parent) {
    const out = [];
    let run = '';
    const flush = () => { if (run.trim()) out.push(run.trim()); run = ''; };
    for (const c of parent.childNodes) {
      const t = c.nodeType === 1 ? c.tagName.toLowerCase() : '';
      if (!BLOCK.has(t)) { run += nodeInline(c); continue; }
      flush();
      if (t === 'p' || t === 'div') {
        if ([...c.children].some(x => BLOCK.has(x.tagName.toLowerCase()))) out.push(blocks(c));
        else out.push([...c.childNodes].map(nodeInline).join('').trim());
      } else if (t === 'ul' || t === 'ol') {
        out.push([...c.children].map((li, i) => (t === 'ol' ? i + 1 + '. ' : '- ') + [...li.childNodes].map(nodeInline).join('').trim()).join('\n'));
      } else if (t === 'blockquote') out.push(blocks(c).split('\n').map(l => '> ' + l).join('\n'));
      else if (t === 'pre') out.push('```\n' + c.textContent.replace(/\n$/, '') + '\n```');
      else if (/^h[1-4]$/.test(t)) out.push('#'.repeat(Number(t[1])) + ' ' + [...c.childNodes].map(nodeInline).join('').trim());
      else if (t === 'hr') out.push('---');
    }
    flush();
    return out.filter(x => x !== '').join('\n\n');
  }
  const htmlToMd = root => blocks(root);

  // ---------- Ảnh đính kèm ----------
  // Ảnh trong mô tả/comment là tên file đính kèm; cần token để tải nên giao cho app (resolver) lấy rồi gắn dạng data URL.
  let resolver = null;
  const setImageResolver = fn => { resolver = fn; };
  async function hydrate(root) {
    for (const img of root.querySelectorAll('img.md-img[data-src]:not([data-done])')) {
      img.dataset.done = '1';
      if (img.dataset.w) img.style.width = img.dataset.w.endsWith('%') || img.dataset.w.endsWith('px') ? img.dataset.w : img.dataset.w + 'px';
      img.classList.add('loading');
      const src = img.dataset.src;
      Promise.resolve(resolver ? resolver(src) : null).then(url => {
        img.classList.remove('loading');
        if (url) img.src = url;
        else { img.classList.add('broken'); img.title = tr('editor.imageError', src); }
      }).catch(() => { img.classList.remove('loading'); img.classList.add('broken'); img.title = tr('editor.imageError', src); });
    }
  }
  const render = md => mdToHtml(md);
  const renderInto = (el, md, full) => { el.innerHTML = mdToHtml(md, full); hydrate(el); };

  // ---------- Chọn emoji ----------
  let pop = null;
  function pickEmoji(anchor, cb) {
    closePop();
    pop = document.createElement('div');
    pop.className = 'emoji-pop';
    for (const e of EMOJIS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = e;
      b.onmousedown = ev => ev.preventDefault();
      b.onclick = () => { closePop(); cb(e); };
      pop.append(b);
    }
    // Hộp thoại mở bằng showModal() nằm ở lớp trên cùng của trang: popup gắn vào body sẽ bị che mất, nên phải gắn vào chính hộp thoại đó
    (anchor.closest('dialog[open]') || document.body).append(pop);
    const r = anchor.getBoundingClientRect();
    pop.style.top = Math.min(r.bottom + 4, innerHeight - 140) + 'px';
    pop.style.left = Math.max(4, Math.min(r.left, innerWidth - 220)) + 'px';
    setTimeout(() => document.addEventListener('mousedown', outside, true), 0);
  }
  const outside = e => { if (pop && !pop.contains(e.target)) closePop(); };
  function closePop() { pop?.remove(); pop = null; document.removeEventListener('mousedown', outside, true); }

  // ---------- Bộ soạn thảo ----------
  let inited = false;
  function createEditor(host, { placeholder = '', onFiles, onSubmit } = {}) {
    if (!inited) { document.execCommand('defaultParagraphSeparator', false, 'p'); inited = true; }
    host.classList.add('ed');
    host.innerHTML = `<div class="ed-bar">
        <button type="button" data-c="bold" data-i18n-title="editor.bold"><b>B</b></button>
        <button type="button" data-c="italic" data-i18n-title="editor.italic"><i>I</i></button>
        <button type="button" data-c="strike" data-i18n-title="editor.strike"><s>S</s></button>
        <button type="button" data-c="quote" data-i18n-title="editor.quote">❝</button>
        <button type="button" data-c="ul" data-i18n-title="editor.list">• ≡</button>
        <button type="button" data-c="ol" data-i18n-title="editor.orderedList">1. ≡</button>
        <button type="button" data-c="code" data-i18n-title="editor.code">&lt;/&gt;</button>
        <button type="button" data-c="link" data-i18n-title="editor.link">🔗</button>
        <button type="button" data-c="emoji" data-i18n-title="editor.emoji">😀</button>
        <span class="ed-linkrow" hidden><input class="ed-url" placeholder="https://…"><button type="button" class="ed-ok">OK</button></span>
        <span class="ed-sp"></span>
        <span class="ed-mode"><button type="button" data-m="v" class="on">Visual</button><button type="button" data-m="m">Markdown</button></span>
      </div>
      <div class="ed-vis" contenteditable="true"></div>
      <textarea class="ed-md" rows="6" hidden></textarea>`;
    I18n.apply(host);
    const vis = host.querySelector('.ed-vis'), md = host.querySelector('.ed-md');
    const linkRow = host.querySelector('.ed-linkrow'), url = host.querySelector('.ed-url');
    vis.dataset.ph = placeholder;
    md.placeholder = placeholder;
    let mode = 'v', savedRange = null;

    const syncEmpty = () => vis.classList.toggle('empty', !vis.textContent.trim() && !vis.querySelector('li,pre,img'));
    const setVisual = text => { vis.innerHTML = mdToHtml(text) || '<p><br></p>'; syncEmpty(); hydrate(vis); };
    const getMd = () => (mode === 'm' ? md.value : htmlToMd(vis)).replace(/\s+$/, '');
    const setMd = text => { md.value = text || ''; setVisual(text); };
    vis.addEventListener('input', syncEmpty);
    syncEmpty();

    // Gõ ngay sau chữ đậm (vd. tiêu đề "Mục tiêu:" của mẫu, hoặc dòng mới sau nó) thì chữ gõ ra là chữ thường;
    // chỉ đậm khi người dùng tự bật B (nút hoặc Cmd/Ctrl+B). Sửa giữa một đoạn đậm có sẵn thì vẫn giữ đậm.
    let userBold = false, boldBlock = null; // B do người dùng bật chỉ có hiệu lực trong dòng đang soạn
    const blockAt = () => { const n = getSelection().anchorNode; return (n?.nodeType === 1 ? n : n?.parentElement)?.closest('p,li,div,h1,h2,h3,h4,blockquote') || null; };
    const markBold = () => { userBold = document.queryCommandState('bold'); boldBlock = blockAt(); };
    vis.addEventListener('beforeinput', e => {
      if (e.inputType === 'formatBold') { setTimeout(markBold); return; }
      if (userBold && blockAt() !== boldBlock) userBold = false;
      if (e.inputType !== 'insertText' || !e.data || userBold || !document.queryCommandState('bold')) return;
      const sel = getSelection();
      if (!sel.rangeCount || !sel.isCollapsed) return;
      const r = sel.getRangeAt(0), n = r.startContainer, el = n.nodeType === 1 ? n : n.parentElement;
      const strong = el?.closest('strong,b');
      if (strong && vis.contains(strong)) {
        const rest = document.createRange(); rest.setStart(r.startContainer, r.startOffset); rest.setEnd(strong, strong.childNodes.length);
        if (rest.toString()) return; // con trỏ nằm giữa đoạn đậm
        e.preventDefault();
        const t = document.createTextNode(e.data);
        strong.after(t);
        sel.collapse(t, t.length);
        vis.dispatchEvent(new Event('input'));
      } else { e.preventDefault(); document.execCommand('bold'); document.execCommand('insertText', false, e.data); }
    });
    vis.addEventListener('mousedown', () => { userBold = false; });
    vis.addEventListener('keydown', e => { if (/^(Arrow|Home|End|Page)/.test(e.key)) userBold = false; });

    const keepFocus = e => e.preventDefault(); // bấm nút thanh công cụ không làm mất vùng chọn
    host.querySelector('.ed-bar').addEventListener('mousedown', e => { if (e.target.closest('button')) keepFocus(e); });
    host.querySelector('.ed-bar').addEventListener('click', e => {
      const b = e.target.closest('button[data-c]');
      if (!b || mode === 'm') return;
      vis.focus();
      const c = b.dataset.c, sel = getSelection();
      if (c === 'bold') { document.execCommand('bold'); markBold(); }
      else if (c === 'italic') document.execCommand('italic');
      else if (c === 'strike') document.execCommand('strikeThrough');
      else if (c === 'ul') document.execCommand('insertUnorderedList');
      else if (c === 'ol') document.execCommand('insertOrderedList');
      else if (c === 'quote') document.execCommand('formatBlock', false, sel.anchorNode?.parentElement?.closest('blockquote') ? 'p' : 'blockquote');
      else if (c === 'code') { if (sel && !sel.isCollapsed) document.execCommand('insertHTML', false, '<code>' + esc(sel.toString()) + '</code>'); }
      else if (c === 'emoji') pickEmoji(b, em => { vis.focus(); document.execCommand('insertText', false, em); });
      else if (c === 'link') {
        savedRange = sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null;
        linkRow.hidden = false;
        url.value = '';
        url.focus();
      }
      syncEmpty();
    });
    const applyLink = () => {
      const href = url.value.trim();
      linkRow.hidden = true;
      if (!/^(https?:\/\/|mailto:)/i.test(href)) return;
      vis.focus();
      if (savedRange) { const s = getSelection(); s.removeAllRanges(); s.addRange(savedRange); }
      if (getSelection().isCollapsed) document.execCommand('insertHTML', false, `<a href="${esc(href)}">${esc(href)}</a>`);
      else document.execCommand('createLink', false, href);
    };
    host.querySelector('.ed-ok').onclick = applyLink;
    url.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); applyLink(); } else if (e.key === 'Escape') linkRow.hidden = true; };

    host.querySelectorAll('.ed-mode button').forEach(b => b.onclick = () => {
      const to = b.dataset.m;
      if (to === mode) return;
      if (to === 'm') md.value = htmlToMd(vis); else setVisual(md.value);
      mode = to;
      vis.hidden = to === 'm';
      md.hidden = to !== 'm';
      host.querySelector('.ed-bar').classList.toggle('md', to === 'm');
      host.querySelectorAll('.ed-mode button').forEach(x => x.classList.toggle('on', x === b));
      (to === 'm' ? md : vis).focus();
    });

    // Dán: văn bản thuần (không kéo theo định dạng của nơi khác); có file/ảnh thì chuyển cho onFiles
    const takeFiles = (files, e) => { if (files.length && onFiles) { e.preventDefault(); onFiles([...files]); return true; } return false; };
    // Chép ô bảng tính / đoạn văn bản thường kèm cả ảnh chụp của nó: khi đó người dùng muốn dán chữ, không phải đính kèm ảnh
    const isTextCopy = d => d.types.includes('text/html') && !!d.getData('text/plain').trim();
    vis.addEventListener('paste', e => {
      if (!isTextCopy(e.clipboardData) && takeFiles(e.clipboardData.files, e)) return;
      e.preventDefault();
      document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
    });
    md.addEventListener('paste', e => { if (!isTextCopy(e.clipboardData)) takeFiles(e.clipboardData.files, e); });
    for (const t of [vis, md]) {
      t.addEventListener('dragover', e => { if (onFiles) { e.preventDefault(); host.classList.add('drag'); } });
      t.addEventListener('dragleave', () => host.classList.remove('drag'));
      t.addEventListener('drop', e => { host.classList.remove('drag'); takeFiles(e.dataTransfer.files, e); });
      t.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && onSubmit) { e.preventDefault(); onSubmit(); } });
    }
    return {
      el: host,
      getMarkdown: getMd,
      setMarkdown: setMd,
      clear: () => setMd(''),
      isEmpty: () => !getMd().trim(),
      focus: () => (mode === 'm' ? md : vis).focus(),
      focusEnd() { // đặt con trỏ ở cuối nội dung (dùng khi chèn sẵn đoạn trích để trả lời)
        if (mode === 'm') { md.focus(); md.selectionStart = md.selectionEnd = md.value.length; return; }
        vis.focus();
        const s = getSelection(), r = document.createRange();
        r.selectNodeContents(vis); r.collapse(false);
        s.removeAllRanges(); s.addRange(r);
      },
    };
  }

  const relTime = ms => {
    const s = Math.max(0, (Date.now() - ms) / 1000);
    if (s < 60) return tr('time.justNow');
    if (s < 3600) return tr('time.minutesAgo', Math.floor(s / 60));
    if (s < 86400) return tr('time.hoursAgo', Math.floor(s / 3600));
    if (s < 7 * 86400) return tr('time.daysAgo', Math.floor(s / 86400));
    return new Date(ms).toLocaleDateString(I18n.locale());
  };

  return { createEditor, mdToHtml, htmlToMd, render, renderInto, hydrate, setImageResolver, pickEmoji, relTime, esc };
})();
