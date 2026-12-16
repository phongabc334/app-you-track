module.exports = async ({ ev, sleep, shot }) => {
  await ev('document.querySelector("#showdone").click(); 1'); await sleep(4000);
  console.log(await ev('[...document.querySelectorAll("li.task")].map(l=>(l.classList.contains("child")?"   ↳ ":"")+l.querySelector(".key").textContent+(l.querySelector(".parentref")?" ("+l.querySelector(".parentref").textContent.trim()+")":"")).join("\\n")'));
  await shot('scripts/e2e/tree.png');
};
