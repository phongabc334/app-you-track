module.exports = async ({ ev, sleep }) => {
  await ev(`document.querySelector('#showdone').checked=true; document.querySelector('#showdone').dispatchEvent(new Event('change')); 1`); await sleep(4000);
  console.log(await ev(`[...document.querySelectorAll('#list li')].map(li=>li.querySelector('.key').textContent+' | '+li.className+' | badge="'+li.querySelector('.badge').textContent+'"').join('\\n')`));
  console.log('đếm:', await ev(`['all','over','soon','nodue'].map(f=>f+'='+document.querySelector('#c-'+f).textContent).join(' ')`));
};
