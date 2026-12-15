// CHỈ ĐỌC: kiểm tra giao diện tải không lỗi sau khi gỡ phần ghi giờ.
module.exports = async ({ ev, sleep, logs }) => {
  await sleep(5000);
  console.log('banner:', await ev('document.querySelector("#banner").hidden ? "(không lỗi)" : document.querySelector("#banner").textContent'));
  console.log('chip:', await ev('document.querySelector("#kichip").textContent'));
  console.log('còn phần tử ghi giờ/bấm giờ?', await ev('!!document.querySelector("#timerbar, #stopdlg, #d-work-form, #s-worklog") || [...document.querySelectorAll("button")].some(b=>b.textContent.includes("⏱"))'));
  await ev('document.querySelector("#showdone").click(); 1'); await sleep(2500);
  console.log('hàng task (cả đã xong):', await ev('document.querySelectorAll("li.task").length'), '| nút ⏱ còn không:', await ev('[...document.querySelectorAll("li.task button")].some(b=>b.textContent==="⏱")'));
  await ev('[...document.querySelectorAll("li.task .sum")][0].click(); 1'); await sleep(2500);
  console.log('chi tiết mở được:', await ev('document.querySelector("#detail").open'), '| tiêu đề:', await ev('document.querySelector("#d-title").textContent.slice(0,40)'), '| có form ghi giờ:', await ev('!!document.querySelector("#d-min")'));
  await ev('document.querySelector("#d-close").click(); document.querySelector("nav button[data-tab=settings]").click(); 1');
  console.log('cài đặt: có mục log giờ?', await ev('/log giờ|ghi giờ/i.test(document.querySelector("#tab-settings").textContent)'));
};
