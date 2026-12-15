module.exports = async ({ ev, sleep }) => {
  await ev('document.querySelector("nav button[data-tab=settings]").click(); 1'); await sleep(500);
  console.log('trợ giúp:', await ev(`document.querySelector('#upd-help').textContent`));
  await ev(`document.querySelector('#upd-check').click(); 1`); await sleep(3500);
  console.log('kết quả kiểm tra:', await ev(`document.querySelector('#upd-info').textContent`), '| banner ẩn:', await ev(`document.querySelector('#update-bar').hidden`));
  console.log('giả lập có bản mới:', await ev(`(showUpdate({status:'available',version:'9.9.9',current:'1.0.1',manual:true,url:'x'}), document.querySelector('#update-text').textContent+' / nút: '+document.querySelector('#update-btn').textContent+' / ẩn: '+document.querySelector('#update-bar').hidden)`));
  console.log('giả lập tải xong:', await ev(`(showUpdate({status:'ready',version:'9.9.9',current:'1.0.1'}), document.querySelector('#update-btn').textContent)`));
};
