module.exports = async ({ ev, sleep }) => {
  await ev(`(async()=>{const s=document.querySelector('#source'); s.value='overdue'; if(!s.value) s.selectedIndex=1; s.dispatchEvent(new Event('change'));})()`); await sleep(3000);
  console.log('nguồn:', await ev(`document.querySelector('#source').selectedOptions[0].textContent`));
  await ev(`window.__n=0; const o=api.queryTasks; window.api2=1; 1`);
  const before = await ev(`document.querySelectorAll('#list li').length`);
  await ev(`window.dispatchEvent(new Event('focus')); 1`); await sleep(4000);
  console.log('số dòng trước/sau focus:', before, await ev(`document.querySelectorAll('#list li').length`));
};
