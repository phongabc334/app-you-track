module.exports = async ({ ev, sleep, shot }) => {
  await ev(`(async()=>{const t=(await api.queryTasks('issue id: BET-51'))[0]; openDetail(t);})()`); await sleep(5000);
  console.log('link quan hệ:', await ev(`[...document.querySelectorAll('#d-links a.ilink')].map(a=>a.textContent).join(' | ')`));
  console.log('nút quay lại ẩn:', await ev(`document.querySelector('#d-back').hidden`));
  await ev(`document.querySelector('#d-links a.ilink').click(); 1`); await sleep(5000);
  console.log('sau khi bấm → tiêu đề:', await ev(`document.querySelector('#d-title').textContent`), '| nút quay lại:', await ev(`document.querySelector('#d-back').textContent`));
  await ev(`document.querySelector('#d-back').click(); 1`); await sleep(4000);
  console.log('quay lại → tiêu đề:', await ev(`document.querySelector('#d-title').textContent`), '| back ẩn:', await ev(`document.querySelector('#d-back').hidden`));
  await shot('D:/crow-AI/YouTrackApp/scripts/e2e/shot-detail2.png');
};
