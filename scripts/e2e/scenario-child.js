module.exports = async ({ ev, sleep }) => {
  await ev('document.querySelector("#showdone").click(); 1'); await sleep(3500);
  await ev('[...document.querySelectorAll("li.task")].find(l=>l.querySelector(".key").textContent=="GAME-129").querySelector(".sum").click(); 1'); await sleep(2500);
  console.log('nút:', await ev('document.querySelector("#d-child").textContent'));
  await ev('document.querySelector("#d-child").click(); 1'); await sleep(5000);
  console.log(await ev('"tab mới: "+!document.querySelector("#tab-new").hidden+" | dự án: "+document.querySelector("#n-project").selectedOptions[0].textContent+" | con: "+document.querySelector("#n-ischild").checked+" | cha: "+document.querySelector("#n-parent").value+" | số lựa chọn cha: "+document.querySelector("#n-parent").options.length+" | optgroup: "+document.querySelectorAll("#n-parent optgroup").length+" | detail mở: "+document.querySelector("#detail").open'));
};
