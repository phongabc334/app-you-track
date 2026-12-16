// CHỈ ĐỌC: kiểm tra danh sách chọn việc cha.
module.exports = async ({ ev, sleep }) => {
  const dump = `(()=>{const s=document.querySelector('#n-parent'); return s.tagName+' | '+[...s.children].map(c=>c.tagName==='OPTGROUP'?'['+c.label+': '+c.children.length+' việc]':c.text).join(' ; ')+'\\nví dụ: '+[...s.querySelectorAll('option')].slice(1,4).map(o=>o.text+(o.dataset.due?' (due='+o.dataset.due+')':'')).join(' || ')})()`;
  await sleep(5000);
  await ev('document.querySelector("nav button[data-tab=new]").click(); 1'); await sleep(5000);
  console.log('AI →', await ev(dump));
  await ev(`(()=>{const s=document.querySelector('#n-project'); s.value=[...s.options].find(o=>o.dataset.short==='GAME').value; s.dispatchEvent(new Event('change'));})()`); await sleep(5000);
  console.log('GAME →', await ev(dump));
  // chọn một việc cha có hạn và thử hạn con sau hạn cha -> phải bị chặn (không tạo gì)
  const r = await ev(`(async()=>{const s=document.querySelector('#n-parent'); const o=[...s.options].find(o=>o.dataset.due); if(!o) return 'không có việc cha nào có hạn để thử'; const c=document.querySelector('#n-ischild'); c.checked=true; c.dispatchEvent(new Event('change')); s.value=o.value; return 'đã chọn '+o.value+' hạn '+new Date(Number(o.dataset.due)).toString().slice(4,21);})()`);
  console.log(r);
  await ev(`(()=>{document.querySelector('#n-summary').value='[TEST app] không tạo'; const set=(l,v)=>{const c=[...document.querySelectorAll('#n-fields label')].find(x=>x.firstChild.textContent.startsWith(l)).querySelector('select,input'); c.value=v;}; set('Estimation','1h'); set('Hạn','2027-06-15T10:00'); document.querySelector('#new-form').requestSubmit();})()`); await sleep(2500);
  console.log('lỗi hiển thị:', await ev(`document.querySelector('#n-hint').hidden?'(không)':document.querySelector('#n-hint').textContent.replace(/\\n/g,' / ').slice(0,200)`));
  console.log('task test bị tạo nhầm:', await ev(`api.queryTasks('project: {GAME} #Unresolved').then(l=>l.filter(t=>t.summary.startsWith('[TEST app]')).length)`));
};
