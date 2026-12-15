// CHỈ ĐỌC: mở tab Tạo task, xem form dựng từ field thật của dự án; KHÔNG bấm tạo.
module.exports = async ({ ev, shot, sleep }) => {
  await sleep(4000);
  await ev('document.querySelector("nav button[data-tab=new]").click(); 1');
  await sleep(4000);
  console.log('dự án:', await ev('[...document.querySelector("#n-project").options].map(o=>o.text).join(", ")'));
  console.log(await ev('[...document.querySelectorAll("#n-fields label")].map(l=>{const c=l.querySelector("select,input,textarea");const t=c.tagName==="SELECT"?"select"+(c.multiple?"[multi]":"")+"("+c.options.length+" lựa chọn, đang chọn: "+([...c.selectedOptions].map(o=>o.text).join("/")||"-")+")":c.type;return l.firstChild.textContent+" → "+t}).join("\\n")'));
  await shot('D:/crow-AI/YouTrackApp/scripts/e2e/shot-form.png');
  // đổi sang dự án khác để chắc form dựng lại
  await ev('const s=document.querySelector("#n-project"); s.selectedIndex=1; s.dispatchEvent(new Event("change")); 1'); await sleep(3000);
  console.log('dự án 2 có', await ev('document.querySelectorAll("#n-fields label").length'), 'field | lỗi:', await ev('document.querySelector("#n-msg").textContent||"(không)"'));
};
