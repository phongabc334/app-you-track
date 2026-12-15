// GHI THẬT: tạo 1 task [TEST app] kèm 2 file đính kèm; kiểm tra vị trí thông báo lỗi. Xóa task bằng delete-test.js sau đó.
module.exports = async ({ ev, shot, sleep }) => {
  const q = s => `document.querySelector('${s}')`;
  await sleep(5000);
  await ev('document.querySelector("nav button[data-tab=new]").click(); 1'); await sleep(4500);
  // 1. lỗi thiếu thông tin: phải nằm dưới cùng, ngay trên nút Tạo task
  await ev(`${q('#n-summary')}.value='[TEST app] kèm file đính kèm'`);
  await ev(`(()=>{const l=[...document.querySelectorAll('#n-fields label')].find(x=>x.firstChild.textContent.startsWith('Estimation')); l.querySelector('input').value='';})()`);
  await ev(`${q('#new-form')}.requestSubmit(); 1`); await sleep(1200);
  console.log('lỗi:', await ev(`${q('#n-errors')}.textContent.replace(/\\n/g,' / ')`));
  console.log('thứ tự phần tử cuối form:', await ev(`[...document.querySelector('#new-form').children].slice(-4).map(c=>c.id||c.className||c.tagName).join(' → ')`));
  console.log('#n-errors nằm ngay trên nút Tạo task:', await ev(`${q('#n-errors')}.nextElementSibling.querySelector('button.primary')?.textContent`));
  // 2. thêm 2 file (một .txt, một ảnh PNG 1x1) rồi tạo
  await ev(`(()=>{const png=Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='),c=>c.charCodeAt(0)); addFiles([new File(['Ghi chú test đính kèm'],'ghi-chu.txt',{type:'text/plain'}), new File([png],'image.png',{type:'image/png'})]);})()`);
  console.log('danh sách file:', await ev(`${q('#n-filelist')}.textContent`));
  await ev(`(()=>{const set=(l,v)=>{const c=[...document.querySelectorAll('#n-fields label')].find(x=>x.firstChild.textContent.startsWith(l)).querySelector('select,input'); c.value=v;}; set('Estimation','1h'); set('Hạn','2026-12-29T10:00');})()`);
  await ev(`${q('#new-form')}.requestSubmit(); 1`); await sleep(7000);
  console.log('kết quả:', await ev(`${q('#n-msg')}.textContent + ' | lỗi: ' + (${q('#n-errors')}.hidden ? '(không)' : ${q('#n-errors')}.textContent)`));
  console.log('danh sách file sau khi tạo:', JSON.stringify(await ev(`${q('#n-filelist')}.textContent`)));
};
