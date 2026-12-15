module.exports = async ({ ev, sleep }) => {
  await ev(`document.querySelector('nav button[data-tab=settings]').click(); 1`); await sleep(800);
  console.log('thông tin log trước:', await ev(`document.querySelector('#log-info').textContent`));
  await ev(`document.querySelector('#s-debuglog').checked=true; document.querySelector('#set-form').requestSubmit(); 1`); await sleep(4000);
  await ev(`api.taskDetail('3-999999').catch(e=>e.message)`);
  await ev(`api.refresh(); 1`); await sleep(4000);
  await ev(`document.querySelector('nav button[data-tab=settings]').click(); 1`); await sleep(500);
  console.log('thông tin log sau:', await ev(`document.querySelector('#log-info').textContent`));
};
