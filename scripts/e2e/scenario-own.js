module.exports = async ({ ev, sleep }) => {
  await ev('document.querySelector("nav button[data-tab=projects]").click(); 1'); await sleep(3000);
  console.log(await ev('JSON.stringify(projInfo.projects.find(p=>p.shortName=="PT").members)+" perms:"+projInfo.projects.find(p=>p.shortName=="PT").perms.filter(k=>/project-/.test(k)).join(",")'));
  await ev('[...document.querySelectorAll("#p-list .prow")].find(r=>r.textContent.includes("project-test")).querySelector(".phead").click(); 1'); await sleep(800);
  console.log(await ev('[...document.querySelectorAll("#p-list .pactions button")].map(b=>b.textContent).join(" | ")+" ; ✕: "+document.querySelectorAll(".chip .x").length'));
};
