// GHI THẬT: tạo việc cha + việc con [TEST app] qua form, kiểm tra liên kết và ràng buộc hạn. Sẽ xóa sau bằng delete-test2.js
module.exports = async ({ ev, sleep }) => {
  const q = s => `document.querySelector('${s}')`;
  await sleep(5000);
  await ev('document.querySelector("nav button[data-tab=new]").click(); 1'); await sleep(4500);
  const setf = (label, v) => `(()=>{const l=[...document.querySelectorAll('#n-fields label')].find(x=>x.firstChild.textContent.startsWith('${label}')); const c=l.querySelector('select,input,textarea'); c.value=${JSON.stringify(v)}; c.dispatchEvent(new Event('change')); })()`;
  const submit = async name => { await ev(`${q('#new-form')}.requestSubmit(); 1`); await sleep(3500); const h = await ev(`${q('#n-hint')}.hidden ? '' : ${q('#n-hint')}.textContent`); console.log(name, '→', h.replace(/\n/g, ' / ') || '(không lỗi)', '| msg:', await ev(`${q('#n-msg')}.textContent`)); };
  console.log('CA5 việc cha không tồn tại:'); await ev(`${q('#n-summary')}.value='[TEST app] con mồ côi'`); await ev(setf('Estimation','1h')); await ev(`(()=>{const c=${q('#n-ischild')}; c.checked=true; c.dispatchEvent(new Event('change'));})()`); await ev(`${q('#n-parent')}.value='AI-99999'`); await submit('  ');
  await ev(`${q('#n-parent')}.value=''`);
  await ev('window.confirm = () => true; 1'); // để trống Estimation thì app hỏi lại
  // việc cha
  await ev(`${q('#n-summary')}.value='[TEST app] Việc cha (hạn tổng)'`);
  await ev(`(()=>{const c=${q('#n-ischild')}; c.checked=false; c.dispatchEvent(new Event('change'));})()`);
  await ev(setf('Loại việc', 'Feature')); await ev(setf('Estimation', '')); await ev(setf('Hạn', '2026-12-30T17:30'));
  console.log('việc cha: Loại việc =', await ev(`[...document.querySelectorAll('#n-fields label')].find(x=>x.firstChild.textContent.startsWith('Loại việc')).querySelector('select').value`));
  await submit('Tạo việc cha');
  const parent = (await ev(`api.queryTasks('summary: {[TEST app] Việc cha}').then(l=>l.map(t=>t.key).join(','))`));
  console.log('key việc cha =', parent);
  await ev(`(()=>{const c=${q('#n-ischild')}; c.checked=true; c.dispatchEvent(new Event('change'));})()`);
  // việc con hạn SAU hạn cha -> phải bị chặn
  await ev(`${q('#n-summary')}.value='[TEST app] Việc con'`); await ev(`${q('#n-parent')}.value='${parent}'`);
  await ev(setf('Loại việc', 'Task')); await ev(setf('Estimation', '2h')); await ev(setf('Hạn', '2026-12-31T10:00'));
  await submit('Con có hạn sau cha (phải bị chặn)');
  await ev(setf('Hạn', '2026-12-29T10:00'));
  await submit('Con hạn hợp lệ');
  console.log('cha → chi tiết liên kết:', await ev(`api.queryTasks('issue id: ${parent}').then(l=>api.taskDetail(l[0].id)).then(d=>JSON.stringify((d.links||[]).filter(l=>l.issues.length).map(l=>({dir:l.direction,type:(l.direction==='OUTWARD'?l.linkType.sourceToTarget:l.linkType.targetToSource),issues:l.issues.map(i=>i.idReadable)}))))`));
  console.log('danh sách của tôi:', await ev(`api.getTasks().then(d=>d.tasks.filter(t=>t.summary.startsWith('[TEST app]')).map(t=>t.key+' type='+t.type+' est='+t.estMin+' hasChildren='+t.hasChildren).join(' ; '))`));
  console.log('DÒNG task cha có cảnh báo thiếu KI?', await ev(`document.querySelector('nav button[data-tab=tasks]').click(), [...document.querySelectorAll('li.task')].filter(l=>l.textContent.includes('Việc cha')).map(l=>l.querySelector('.miss')?.textContent||'(không cảnh báo)').join('')`));
};
