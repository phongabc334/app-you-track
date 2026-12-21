// Thả biểu cảm và trả lời comment trong chi tiết task (chạy cùng mock-board.js).
// Hộp chi tiết mở bằng showModal() nằm ở lớp trên cùng: popup emoji gắn vào body từng bị che nên bấm không thấy gì.
const assert = require('assert');
module.exports = async ({ ev, sleep }) => {
  const ok = (a, b, name) => { assert.deepStrictEqual(a, b, name); console.log('  ✓ ' + name); };
  const until = async (expr, what) => { for (let i = 0; i < 60; i++) { if (await ev(expr) === true) return; await sleep(150); } throw new Error('Chờ quá lâu: ' + what); };
  await ev(`api.saveSettings({baseUrl:'http://127.0.0.1:5181',token:'test-token',dueField:'Hạn',stateField:'Trạng thái'}).then(()=>1)`);
  await ev('document.querySelector("header nav button[data-tab=board]").click();1');
  await until('!!document.querySelector("[data-key=WEB-2]")', 'bảng tải xong');
  await ev('document.querySelector("[data-key=WEB-2]").click();1');
  await until('document.querySelectorAll("#d-comments .cm").length>0', 'mở chi tiết');

  console.log('Thả biểu cảm');
  const card = 'document.querySelectorAll("#d-comments .cm")[0]'; // comment đầu (của Bình)
  await ev(`${card}.querySelector('.cm-acts button[title="Thả emoji"]').click();1`); await sleep(200);
  // popup phải nằm TRONG hộp thoại và thật sự nhìn thấy / bấm được (không bị lớp trên cùng che)
  ok(await ev('(()=>{const p=document.querySelector(".emoji-pop");return !!p&&!!p.closest("dialog#detail")})()'), true, 'popup emoji nằm trong hộp chi tiết');
  ok(await ev('(()=>{const b=document.querySelector(".emoji-pop button"),r=b.getBoundingClientRect(),t=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return t===b})()'), true, 'popup emoji không bị che, bấm được');
  await ev('document.querySelector(".emoji-pop button").click();1');
  await until(`${card}.querySelectorAll(".rx .chip").length===1`, 'biểu cảm hiện dưới comment');
  ok(await ev(`${card}.querySelector(".rx .chip").classList.contains("mine")`), true, 'biểu cảm của mình được đánh dấu');

  console.log('Trả lời comment');
  await ev(`${card}.querySelector('.cm-acts button[title="Trả lời comment này"]').click();1`); await sleep(300);
  const md = await ev('commentEd.getMarkdown()');
  assert.ok(/^> \*\*.+\*\*: Cập nhật giúp mình phần đơn hàng nhé/.test(md) && /@binh\s*$/.test(md.trim()), md);
  console.log('  ✓ ô soạn có đoạn trích và nhắc @người viết');
  ok(await ev('document.querySelector("#d-comment-box").contains(document.activeElement)'), true, 'con trỏ nằm trong ô soạn');
  ok(await ev('(()=>{const s=getSelection(),r=document.querySelector("#d-comment-box .ed-vis, #d-comment-box [contenteditable]");return !!r&&r.contains(s.anchorNode)&&s.isCollapsed})()'), true, 'con trỏ đặt ở cuối nội dung');
  await ev('document.querySelector("#d-close").click();1');
  console.log('✅ biểu cảm và trả lời đạt');
};
