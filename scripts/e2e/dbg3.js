module.exports = async ({ ev, sleep }) => {
  await ev('document.querySelector("nav button[data-tab=new]").click(); 1'); await sleep(6000);
  await ev(`(()=>{const c=ctl('Loại việc'); c.value='Bug'; c.dispatchEvent(new Event('change'));})()`); await sleep(300);
  console.log(await ev(`JSON.stringify({type: ctl('Loại việc').value, auto: autoDesc.slice(0,30), cur: descEd.getMarkdown().slice(0,30)})`));
  console.log(await ev(`(()=>{const cur=descEd.getMarkdown().trim(); return JSON.stringify([cur===autoDesc.trim(), cur.length, autoDesc.trim().length])})()`));
};
