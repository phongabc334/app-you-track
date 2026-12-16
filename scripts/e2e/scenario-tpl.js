module.exports = async ({ ev, sleep }) => {
  await ev('document.querySelector("nav button[data-tab=projects]").click(); 1'); await sleep(2500);
  await ev('document.querySelector("#p-new").click(); 1'); await sleep(2000);
  console.log(await ev('[...document.querySelector("#pn-template").options].map(o=>o.textContent).join(" / ")'));
  await ev('const s=document.querySelector("#pn-template"); s.value="scrum"; s.onchange(); 1');
  console.log(await ev('document.querySelector("#pn-tpl-desc").textContent'));
  await ev('document.querySelector("#pn-cancel").click(); 1');
};
