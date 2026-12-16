module.exports = async ({ ev, sleep }) => {
  await sleep(3000);
  await ev('document.querySelector("nav button[data-tab=settings]").click(); 1'); await sleep(500);
  console.log(await ev('["#s-comment","#s-comment-rep","#s-comment-qa"].map(s=>document.querySelector(s).checked).join(",")+" | "+document.querySelector("#s-comment-rep").parentElement.textContent.trim()'));
};
