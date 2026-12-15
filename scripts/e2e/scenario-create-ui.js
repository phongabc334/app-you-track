// Tạo 1 task [TEST app] qua đúng form UI trên YouTrack thật, kiểm tra rồi đóng task.
module.exports = async ({ ev, shot, sleep }) => {
  await sleep(4000);
  await ev('document.querySelector("nav button[data-tab=new]").click(); 1'); await sleep(3500);
  console.log(await ev(`(() => {
    const set = (label, fn) => { const l=[...document.querySelectorAll('#n-fields label')].find(x=>x.firstChild.textContent.startsWith(label)); const c=l.querySelector('select,input,textarea'); fn(c); return c; };
    document.querySelector('#n-summary').value='[TEST app] Tạo qua form UI - có thể xóa';
    document.querySelector('#n-desc').value='Test form UI';
    set('Loại việc', c=>c.value='Feature');
    set('Thị trường', c=>{ c.options[2].selected=true; c.options[3].selected=true; });
    set('Estimation', c=>c.value='2h');
    set('Hạn', c=>c.value='2026-12-18T16:30');
    set('Số lần mở lại', c=>c.value='3');
    set('QA phụ trách', c=>c.selectedIndex=1);
    document.querySelector('#new-form').requestSubmit();
    return 'đã gửi form';
  })()`));
  await sleep(4000);
  console.log('thông báo:', await ev('document.querySelector("#n-msg").textContent'));
  const r = await ev(`api.queryTasks('summary: {Tạo qua form UI}').then(l=>l.map(t=>t.key+' | '+t.state+' | due='+(t.due&&new Date(t.due).toString().slice(4,21))+' | resolved='+!!t.resolved).join('\\n'))`);
  console.log('task tìm thấy:\n' + r);
  const key = (r.match(/AI-\d+/) || [])[0];
  console.log('chi tiết:', await ev(`api.queryTasks('issue id: ${key}').then(l=>api.taskDetail(l[0].id)).then(d=>d.customFields.map(f=>f.name+'='+(Array.isArray(f.value)?f.value.map(v=>v.name).join('/'):(f.value?.name??f.value?.fullName??f.value?.presentation??f.value))).join(' | '))`));
  // thao tác UI: vào danh sách, đổi state bằng ô chọn, rồi bấm Hoàn thành
  await ev('document.querySelector("nav button[data-tab=tasks]").click(); document.querySelector("#refresh").click(); 1'); await sleep(2500);
  console.log('đổi state qua UI:', await ev(`(async()=>{const li=[...document.querySelectorAll('li.task')].find(l=>l.textContent.includes('${key}')); if(!li) return 'không thấy dòng task'; const s=li.querySelector('select'); s.value='Testing'; s.dispatchEvent(new Event('change')); await new Promise(r=>setTimeout(r,2500)); const l2=[...document.querySelectorAll('li.task')].find(l=>l.textContent.includes('${key}')); return 'state trên dòng = '+l2.querySelector('select').value + ' | banner=' + (document.querySelector('#banner').hidden?'-':document.querySelector('#banner').textContent);})()`));
  console.log('hoàn thành qua UI:', await ev(`(async()=>{window.confirm=()=>true; const li=[...document.querySelectorAll('li.task')].find(l=>l.textContent.includes('${key}')); li.querySelector('button:last-child').click(); await new Promise(r=>setTimeout(r,3000)); return 'còn trên danh sách mở: '+![...document.querySelectorAll('li.task')].every(l=>!l.textContent.includes('${key}'));})()`));
  await ev('document.querySelector("#showdone").click(); 1'); await sleep(3000);
  console.log('xem cả task đã xong:', await ev('[...document.querySelectorAll("li.task")].map(l=>l.querySelector(".key").textContent+"="+l.querySelector("select").value).join(", ")'));
  await shot('D:/crow-AI/YouTrackApp/scripts/e2e/shot-done.png');
};
