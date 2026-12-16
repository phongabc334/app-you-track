module.exports = async ({ ev, sleep }) => {
  await ev(`(async()=>{const t=(await api.queryTasks('issue id: NEX-8'))[0]; openDetail(t);})()`); await sleep(6000);
  console.log(await ev(`(()=>{const i=document.querySelector('#d-desc img'); return i? JSON.stringify({src:(i.src||'').slice(0,40), w:i.naturalWidth+'x'+i.naturalHeight, style:i.style.width, cls:i.className}) : 'không có img'})()`));
  console.log('html:', await ev(`document.querySelector('#d-desc').innerHTML.slice(-260)`));
  const md = await ev(`(()=>{const d=document.createElement('div'); d.innerHTML=Ed.mdToHtml('x ![](a.png){width=50%} y'); return Ed.htmlToMd(d)})()`);
  console.log('round-trip:', md);
};
