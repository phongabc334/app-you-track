module.exports = async ({ ev, sleep }) => {
  const q = s => `document.querySelector('${s}')`;
  await sleep(5000);
  await ev('document.querySelector("nav button[data-tab=new]").click(); 1'); await sleep(4500);
  const setf = (label, v) => `(()=>{const l=[...document.querySelectorAll('#n-fields label')].find(x=>x.firstChild.textContent.startsWith('${label}')); const c=l.querySelector('select,input,textarea'); c.value=${JSON.stringify(v)}; c.dispatchEvent(new Event('change')); })()`;
  const submit = async name => { await ev(`${q('#new-form')}.requestSubmit(); 1`); await sleep(4000); const h = await ev(`${q('#n-hint')}.hidden ? '' : ${q('#n-hint')}.textContent`); console.log(name, '→', h.replace(/\n/g, ' / ') || '(không lỗi)', '| msg:', await ev(`${q('#n-msg')}.textContent`)); };
  const fill = async due => { await ev(`${q('#n-summary')}.value='[TEST app] Việc con của AI-26'`); await ev(`(()=>{const c=${q('#n-ischild')}; c.checked=true; c.dispatchEvent(new Event('change'));})()`); await ev(`${q('#n-parent')}.value='AI-26'`); await ev(setf('Estimation', '2h')); await ev(setf('Hạn', due)); };
  await fill('2026-12-31T10:00'); await submit('Con hạn 31/12 sau hạn cha 30/12 (phải bị chặn)');
  await fill('2026-12-29T10:00'); await submit('Con hạn 29/12 hợp lệ');
  console.log('liên kết của cha AI-26:', await ev(`api.queryTasks('issue id: AI-26').then(l=>api.taskDetail(l[0].id)).then(d=>JSON.stringify((d.links||[]).filter(l=>l.issues.length).map(l=>({label:(l.direction==='OUTWARD'?l.linkType.sourceToTarget:l.linkType.targetToSource),issues:l.issues.map(i=>i.idReadable)}))))`));
  await ev('document.querySelector("#refresh").click(); 1'); await sleep(2500);
  console.log('trong danh sách:', await ev(`api.getTasks().then(d=>d.tasks.filter(t=>t.summary.startsWith('[TEST app]')).map(t=>t.key+' children='+t.hasChildren).join(' ; '))`));
  console.log('cảnh báo KI trên dòng cha:', await ev(`document.querySelector('nav button[data-tab=tasks]').click(), [...document.querySelectorAll('li.task')].filter(l=>l.textContent.includes('Việc cha')).map(l=>l.querySelector('.miss')?.textContent||'(không cảnh báo)').join('')`));
  // chi tiết hiển thị việc con
  await ev(`[...document.querySelectorAll('li.task .sum')].find(x=>x.textContent.includes('Việc cha')).click(); 1`); await sleep(2500);
  console.log('chi tiết (liên kết):', await ev(`document.querySelector('#d-links').textContent`));
  // đóng việc cha khi còn việc con? (không kiểm tra) ; xóa dọn ở bước sau
};
