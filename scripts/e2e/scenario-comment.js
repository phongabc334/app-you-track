// GHI THẬT trên task [TEST app]: comment qua editor, thả emoji, sửa, xóa.
module.exports = async ({ ev, sleep }) => {
  const q = s => `document.querySelector('${s}')`;
  const KEY = process.env.KEY;
  await sleep(3000);
  await ev(`(async()=>{await api.refresh(); const t=(await api.getTasks()).tasks.find(x=>x.key==='${KEY}'); window.__t=t; openDetail(t);})()`); await sleep(3500);
  console.log('mô tả:', await ev(`${q('#d-desc')}.innerText.slice(0,40)`));
  // comment qua editor (Visual): gõ + in đậm + ghi emoji
  await ev(`(()=>{commentEd.setMarkdown('Xin chào **đậm** và *nghiêng*\\n\\n- mục 1\\n- mục 2 😀'); $('#d-comment-form').requestSubmit();})()`); await sleep(3500);
  console.log('số comment:', await ev(`document.querySelectorAll('#d-comments .cm').length`));
  console.log('html comment:', await ev(`document.querySelector('#d-comments .cm .md').innerHTML`));
  console.log('avatar/tên/thời gian:', await ev(`(()=>{const c=document.querySelector('#d-comments .cm');return c.querySelector('.av').textContent+' | '+c.querySelector('.cm-head').textContent})()`));
  console.log('nút hành động:', await ev(`[...document.querySelectorAll('#d-comments .cm .cm-acts button')].map(b=>b.title).join(', ')`));
  // thả emoji
  await ev(`(async()=>{const d=await api.taskDetail(detailId); await api.addReaction(detailId,d.comments[0].id,'👍'); await loadDetail();})()`); await sleep(2500);
  console.log('reaction chip:', await ev(`[...document.querySelectorAll('#d-comments .chip')].map(b=>b.textContent+(b.classList.contains('mine')?' (mine)':'')).join(',')`));
  // bấm chip để bỏ
  await ev(`document.querySelector('#d-comments .chip').click()`); await sleep(2500);
  console.log('chip sau khi bấm lại:', await ev(`document.querySelectorAll('#d-comments .chip').length`));
  // sửa
  await ev(`document.querySelector('#d-comments .cm-acts button[title^=Sửa]').click()`); await sleep(300);
  await ev(`(()=>{const h=document.querySelector('#d-comments .ed'); h.querySelector('.ed-mode button[data-m=m]').click(); h.querySelector('.ed-md').value='Đã **sửa** nội dung'; [...document.querySelectorAll('#d-comments .actions button')].find(b=>b.textContent==='Lưu').click();})()`); await sleep(3000);
  console.log('sau sửa:', await ev(`document.querySelector('#d-comments .cm .md').innerHTML + ' | ' + document.querySelector('#d-comments .cm-head small').textContent`));
  // xóa
  await ev(`window.confirm=()=>true; document.querySelector('#d-comments .cm-acts button[title^=Xóa]').click()`); await sleep(3000);
  console.log('sau xóa:', await ev(`document.querySelector('#d-comments').textContent`));
};
