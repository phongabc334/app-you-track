module.exports = async ({ ev, sleep }) => {
  await ev('document.querySelector("nav button[data-tab=projects]").click(); 1'); await sleep(2500);
  await ev('document.querySelectorAll("#p-list .phead")[2].click(); 1'); await sleep(1200);
  await ev('document.querySelector("#p-list .pactions .primary").click(); 1'); await sleep(3000);
  console.log(await ev('[...document.querySelectorAll("li.task .meta")].slice(0,6).map(m=>m.textContent).join("\\n")'));
};
