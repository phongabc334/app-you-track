// CHỈ ĐỌC: không tạo/sửa gì trên YouTrack thật.
module.exports = async ({ ev, shot, sleep }) => {
  await sleep(6000);
  console.log('banner:', await ev('document.querySelector("#banner").hidden ? "(không có lỗi)" : document.querySelector("#banner").textContent'));
  console.log('rows hiển thị:', await ev('document.querySelectorAll("li.task").length'));
  console.log('cache:', await ev('api.getTasks().then(d=>JSON.stringify({n:d.tasks.length,error:d.error,at:d.at,keys:d.tasks.slice(0,10).map(t=>t.key+" | "+t.state+" | due="+t.due)}))'));
  for (const q of ['for: me #Unresolved', 'for: me', 'assignee: me #Unresolved', 'Assignee: me', '#Unresolved']) {
    console.log('query', JSON.stringify(q), '=>', await ev(`api.queryTasks(${JSON.stringify(q)}).then(r=>r.length+" task; "+r.slice(0,3).map(t=>t.key+"["+t.state+"]").join(", ")).catch(e=>"LỖI "+e.message.slice(0,250))`));
  }
  console.log('projects:', await ev('api.listProjects().then(p=>p.length+" dự án: "+p.slice(0,5).map(x=>x.shortName).join(",")).catch(e=>"LỖI "+e.message.slice(0,200))'));
  console.log('states:', await ev('api.listStates().then(s=>JSON.stringify(s))'));
  await shot('D:/crow-AI/YouTrackApp/scripts/e2e/shot-real.png');
};
