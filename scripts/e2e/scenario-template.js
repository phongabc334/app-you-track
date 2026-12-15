module.exports = async ({ ev, sleep }) => {
  const d = () => ev(`document.querySelector('#n-desc-box .ed-vis').innerText.replace(/\\n+/g,' | ').slice(0,90)`);
  await ev('document.querySelector("nav button[data-tab=new]").click(); 1'); await sleep(6000);
  console.log('1. mở form:', await d());
  const setType = v => ev(`(()=>{const c=[...document.querySelectorAll('#n-fields label')].find(x=>x.firstChild.textContent.startsWith('Loại việc')).querySelector('select'); c.value='${v}'; c.dispatchEvent(new Event('change'));})()`);
  await setType('Bug'); await sleep(500); console.log('2. chọn Bug:', await d());
  await setType('Task'); await sleep(500); console.log('3. về Task:', await d());
  await ev(`descEd.setMarkdown('Tôi tự viết')`); await setType('Bug'); await sleep(500); console.log('4. đã tự viết rồi chọn Bug (giữ nguyên):', await d());
  await ev(`(()=>{const p=document.querySelector('#n-project'); p.selectedIndex=2; p.dispatchEvent(new Event('change'));})()`); await sleep(6000);
  console.log('5. đổi dự án (mô tả tự viết được giữ):', await d());
  console.log('drafts còn lại:', await ev(`api.projectTemplate('0-6').then(()=> 'ok')`));
};
