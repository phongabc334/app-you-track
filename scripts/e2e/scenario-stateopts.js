module.exports = async ({ ev, sleep, shot }) => {
  await ev('document.querySelector("nav button[data-tab=tasks]").click(); 1'); await sleep(4500);
  await ev('document.querySelector("nav button[data-tab=settings]").click(); 1'); await sleep(800);
  await ev('[...document.querySelectorAll(".setnav button")].find(b=>/Thông báo/.test(b.textContent))?.click(); 1'); await sleep(500);
  console.log(await ev('"vai trò: "+["#s-state-mine","#s-state-rep","#s-state-qa"].map(s=>document.querySelector(s).checked).join(",")+" | trạng thái: "+[...document.querySelectorAll("#s-statelist input")].map(c=>c.value).join(",")'));
  await ev('document.querySelector("#s-statelist input").click(); 1');
  console.log('đọc lại:', await ev('JSON.stringify(readSettings().notifyStateList)'));
  await shot('scripts/e2e/stateopts.png');
  await ev('document.querySelector("#s-statelist input").click(); 1');
};
