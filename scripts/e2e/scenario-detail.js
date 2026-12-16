module.exports = async ({ ev, sleep, shot }) => {
  await ev(`(async()=>{const t=(await api.queryTasks('issue id: NEX-8'))[0]; openDetail(t);})()`); await sleep(5000);
  console.log(await ev(`[...document.querySelectorAll('#d-meta .f')].map(f=>f.querySelector('small').textContent+' = '+f.querySelector('.v').textContent+(f.className.includes('over')?' (QUÁ HẠN)':'')).join('\\n')`));
  await shot('D:/crow-AI/YouTrackApp/scripts/e2e/shot-detail.png');
  await ev(`document.querySelector('#d-desc img').click(); 1`); await sleep(800);
  console.log('lightbox mở:', await ev(`document.querySelector('#lightbox').open`), await ev(`(()=>{const i=document.querySelector('#lb-img'); const r=i.getBoundingClientRect(); return JSON.stringify({natural:i.naturalWidth+'x'+i.naturalHeight, shown:Math.round(r.width)+'x'+Math.round(r.height), vw:innerWidth})})()`));
  await shot('D:/crow-AI/YouTrackApp/scripts/e2e/shot-lightbox.png');
  await ev(`document.querySelector('#lb-img').click(); 1`); await sleep(300);
  console.log('cỡ gốc:', await ev(`(()=>{const r=document.querySelector('#lb-img').getBoundingClientRect(); return Math.round(r.width)+'x'+Math.round(r.height)})()`));
  await ev(`document.querySelector('#lb-close').click(); 1`); await sleep(200);
  console.log('đóng:', await ev(`!document.querySelector('#lightbox').open`));
};
