module.exports = async ({ ev, sleep, shot, logs }) => {
  await ev('document.querySelector("nav button[data-tab=projects]").click(); 1'); await sleep(3000);
  console.log('dự án:', await ev('[...document.querySelectorAll("#p-list .prow .pinfo b")].map(b=>b.textContent).join(", ")'));
  console.log('nút mới hiện:', await ev('!document.querySelector("#p-new").hidden'));
  await ev('document.querySelectorAll("#p-list .phead")[2].click(); 1'); await sleep(6000);
  console.log('body:', await ev('document.querySelectorAll("#p-list .pbody")[2].innerText.replace(/\\n+/g," | ")'));
  console.log('stats:', await ev('document.querySelectorAll("#p-list .pstats")[2].innerText'));
  await shot('scripts/e2e/projects.png');
  await ev('[...document.querySelectorAll("#p-list .pactions button")].find(b=>b.classList.contains("primary")).click(); 1'); await sleep(2500);
  console.log('nguồn:', await ev('document.querySelector("#source").selectedOptions[0].textContent+" | số dòng "+document.querySelectorAll("li.task").length'));
};
