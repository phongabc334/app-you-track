module.exports = async ({ ev, sleep, shot }) => {
  const vis = () => ev(`[...document.querySelectorAll('.sset')].filter(s=>!s.hidden).map(s=>s.dataset.sec+':'+s.querySelectorAll('input,select').length+'ctl').join()`);
  await ev('document.querySelector("header nav button[data-tab=settings]").click(); 1'); await sleep(600);
  console.log('mặc định hiện:', await vis());
  for (const s of ['notify', 'ui', 'update', 'log', 'general']) { await ev(`document.querySelector('.setnav button[data-sec=${s}]').click(); 1`); console.log(s, '→', await vis()); }
  await ev(`document.querySelector('.setnav button[data-sec=ui]').click(); 1`);
  await ev(`document.querySelector('#ui-theme button[data-v=dark]').click(); 1`); await sleep(1000);
  console.log('dark:', await ev(`JSON.stringify({t:document.documentElement.dataset.theme, bg:getComputedStyle(document.body).backgroundColor, card:getComputedStyle(document.querySelector('#set-form')).backgroundColor})`));
  await ev(`document.querySelector('#ui-accent button[data-v=violet]').click(); 1`);
  await ev(`(()=>{const f=document.querySelector('#ui-font'); f.value='times'; f.dispatchEvent(new Event('change')); const s=document.querySelector('#ui-fs'); s.value=16; s.dispatchEvent(new Event('change')); document.querySelector('#ui-compact').click();})()`); await sleep(800);
  console.log('áp dụng:', await ev(`JSON.stringify({pri:getComputedStyle(document.documentElement).getPropertyValue('--pri'), fs:getComputedStyle(document.body).fontSize, font:getComputedStyle(document.body).fontFamily.slice(0,20), compact:document.body.classList.contains('compact')})`));
  await shot('D:/crow-AI/YouTrackApp/scripts/e2e/shot-theme-dark.png');
  console.log('đã lưu vào cấu hình:', await ev(`api.getSettings().then(s=>JSON.stringify(s.ui))`));
  await ev(`document.querySelector('#ui-theme button[data-v=contrast]').click(); 1`); await sleep(500);
  console.log('contrast bg:', await ev(`getComputedStyle(document.body).backgroundColor`));
  await ev(`document.querySelector('#ui-reset').click(); 1`); await sleep(500);
  console.log('sau reset:', await ev(`JSON.stringify(Theme.get())`));
};
