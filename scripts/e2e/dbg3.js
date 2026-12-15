module.exports = async ({ ev, sleep }) => {
  await sleep(2000);
  console.log(await ev(`api.projectFields('0-6').then(f=>f.length+': '+f.map(x=>x.name+(x.defaults.length?'='+x.defaults:'')).join(' | '))`));
  await ev('document.querySelector("nav button[data-tab=new]").click(); 1'); await sleep(9000);
  console.log(await ev(`[...document.querySelectorAll('#n-fields label')].filter(l=>l.querySelector('select,input,textarea')&&l.parentElement.id==='n-fields').map(l=>l.firstChild.textContent.trim()).join(' | ')`));
};
