module.exports = async ({ ev, sleep }) => {
  await sleep(3000);
  await ev(`(async()=>{const t=(await api.queryTasks('issue id: AI-37')); openDetail((t.tasks||t)[0]);})()`); await sleep(3500);
  console.log('hiển thị:', await ev(`document.querySelectorAll('#d-comments .cm').length+' | '+document.querySelector('#d-comments').textContent.slice(0,40)`));
  console.log('raw:', await ev(`api.taskDetail(detailId).then(d=>JSON.stringify(d.comments.map(c=>[c.id,c.deleted])))`));
};
