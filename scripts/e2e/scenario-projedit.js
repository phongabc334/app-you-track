module.exports = async ({ ev, sleep, shot }) => {
  await ev('document.querySelector("nav button[data-tab=projects]").click(); 1'); await sleep(2500);
  await ev('document.querySelectorAll("#p-list .phead")[2].click(); 1'); await sleep(800);
  console.log('thật - nút sửa:', await ev('[...document.querySelectorAll("#p-list .pactions button")].map(b=>b.textContent).join(" | ")+" ; chips ✕: "+document.querySelectorAll(".chip .x").length'));
  await ev('projInfo.projects[3].perms.push("jetbrains.jetpass.project-update"); renderProjects(); document.querySelectorAll("#p-list .phead")[3].click(); 1'); await sleep(1000);
  console.log('giả quyền:', await ev('[...document.querySelectorAll("#p-list .pactions button")].map(b=>b.textContent).join(" | ")+" ; chips ✕: "+document.querySelectorAll(".chip .x").length'));
  await ev('[...document.querySelectorAll("#p-list .pactions button")].find(b=>b.textContent.startsWith("Thêm")).click(); 1'); await sleep(2500);
  console.log('chọn user:', await ev('document.querySelector(".addmember select").options.length+" lựa chọn"'));
  await ev('[...document.querySelectorAll("#p-list .pactions button")].find(b=>b.textContent.startsWith("Sửa")).click(); 1'); await sleep(500);
  console.log('dialog sửa:', await ev('document.querySelector("#pedlg").open+" "+document.querySelector("#pe-name").value+" "+document.querySelector("#pe-short").value'));
  await shot('scripts/e2e/projedit.png');
  await ev('document.querySelector("#pe-cancel").click(); document.querySelector("#p-new").click(); 1'); await sleep(400);
  console.log('dialog mới:', await ev('[...document.querySelector("#pn-template").options].map(o=>o.textContent).join(" / ")'));
  await ev('document.querySelector("#pn-cancel").click(); 1');
};
