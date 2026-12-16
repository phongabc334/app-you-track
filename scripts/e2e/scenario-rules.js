module.exports = async ({ ev, shot, sleep }) => {
  const q = s => `document.querySelector('${s}')`;
  await sleep(5000);
  console.log('chip KI:', await ev(`${q('#kichip')}.className + ' | ' + ${q('#kichip')}.textContent`));
  console.log('dueField trong cấu hình:', await ev('api.getSettings().then(s=>s.dueField+" | check="+s.checkTimes+" | warnWorkHours="+s.warnWorkHours)'));
  await ev('document.querySelector("nav button[data-tab=new]").click(); 1'); await sleep(4500);
  const fieldInfo = `(() => { const o={}; for (const l of document.querySelectorAll('#n-fields label')) { const c=l.querySelector('select,input,textarea'); o[l.firstChild.textContent]= c.value; } return JSON.stringify(o); })()`;
  console.log('form AI, giá trị mặc định:', await ev(fieldInfo));
  console.log('trường bị ẩn (hệ thống tự điền) còn hiển thị?', await ev(`[...document.querySelectorAll('#n-fields label')].some(l=>/Tình trạng hạn|Hoàn thành lúc|Số lần mở lại/.test(l.firstChild.textContent))`));
  const setf = (label, v) => `(()=>{const l=[...document.querySelectorAll('#n-fields label')].find(x=>x.firstChild.textContent.startsWith('${label}')); const c=l.querySelector('select,input,textarea'); c.value=${JSON.stringify(v)}; c.dispatchEvent(new Event('change')); })()`;
  const submit = async name => { await ev(`${q('#new-form')}.requestSubmit(); 1`); await sleep(1500); console.log(name, '→', (await ev(`${q('#n-hint')}.hidden ? '(không có lỗi)' : ${q('#n-hint')}.textContent`)).replace(/\n/g, ' / '), '| msg:', await ev(`${q('#n-msg')}.textContent`)); };

  // Ca 1: Estimation 7h + hạn Chủ nhật 10:00
  await ev(`${q('#n-summary')}.value='[TEST app] ca kiểm tra - không được tạo'`);
  await ev(setf('Estimation', '7h')); await ev(setf('Hạn', '2026-12-20T10:00'));
  await submit('CA1 (7h + Chủ nhật)');
  // Ca 2: sai định dạng + nghỉ trưa
  await ev(setf('Estimation', '2 giờ')); await ev(setf('Hạn', '2026-12-16T12:30'));
  await submit('CA2 (sai định dạng + nghỉ trưa)');
  // Ca 3: thiếu Estimation / Hạn
  await ev(setf('Estimation', '')); await ev(setf('Hạn', ''));
  await submit('CA3 (thiếu Estimation, Hạn)');
  // Ca 4: Bug
  await ev(setf('Loại việc', 'Bug')); await sleep(300);
  console.log('CA4 Bug → hint:', (await ev(`${q('#n-hint')}.textContent.slice(0,90)`)), '| mô tả điền mẫu:', await ev(`${q('#n-desc')}.value.startsWith('Các bước tái hiện')`));
  await ev(setf('Estimation', '1h')); await ev(setf('Hạn', '2026-12-16T10:00'));
  await submit('CA4 (Bug thiếu Mức độ lỗi/Môi trường/QA)');
  // Ca 5: việc con có hạn sau hạn việc cha (cha thật: BET-13 đã đóng, hạn trống -> không chặn). Chỉ kiểm tra mã không tồn tại.
  await ev(setf('Loại việc', 'Task')); await ev(`(()=>{const c=${q('#n-ischild')}; c.checked=true; c.dispatchEvent(new Event('change'));})()`); await ev(`${q('#n-parent')}.value='AI-99999'`);
  await submit('CA5 (việc cha không tồn tại)');
  await ev(`(()=>{const c=${q('#n-ischild')}; c.checked=false; c.dispatchEvent(new Event('change'));})()`);
  // Ca 6: dự án GAME phải có đúng 1 Game + 1 Thị trường
  await ev(`(()=>{const s=${q('#n-project')}; s.value=[...s.options].find(o=>o.dataset.short==='GAME').value; s.dispatchEvent(new Event('change'));})()`); await sleep(4000);
  console.log('GAME → hint:', await ev(`${q('#n-hint')}.textContent.slice(0,80)`));
  await ev(`${q('#n-summary')}.value='[TEST app] ca GAME - không được tạo'`);
  await ev(setf('Estimation', '1h')); await ev(setf('Hạn', '2026-12-16T10:00'));
  await submit('CA6 (GAME thiếu Game/Thị trường)');
  await shot('D:/crow-AI/YouTrackApp/scripts/e2e/shot-rules.png');
  console.log('Task [TEST app] đã bị tạo nhầm?', await ev(`api.queryTasks('summary: {[TEST app] ca}').then(l=>l.length)`));
};
