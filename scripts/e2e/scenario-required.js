module.exports = async ({ ev, sleep }) => {
  const stars = () => ev(`[...document.querySelectorAll('#n-fields > div > label, #n-fields label')].filter(l=>l.querySelector('[data-i]')).map(l=>l.firstChild.textContent.trim()).filter(t=>t.endsWith('*')).join(', ')`);
  const setType = v => ev(`(()=>{const c=ctl('Loại việc'); c.value='${v}'; c.dispatchEvent(new Event('change'));})()`);
  await ev('document.querySelector("nav button[data-tab=new]").click(); 1');
  for (let i = 0; i < 30 && !(await ev('!!reqMap')); i++) await sleep(2000);
  console.log('reqMap:', await ev('JSON.stringify(reqMap)'));
  console.log('Task * :', await stars());
  await setType('Bug'); await sleep(300); console.log('Bug * :', await stars());
  console.log('gợi ý:', await ev(`document.querySelector('#n-hint').textContent`));
  await ev(`document.querySelector('#n-summary').value='ngắn'`);
  await ev(`document.querySelector('#new-form').requestSubmit(); 1`); await sleep(1500);
  console.log('lỗi:', await ev(`document.querySelector('#n-errors').textContent.replace(/\\n/g,' / ')`));
};
