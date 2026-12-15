module.exports = async ({ ev, shot, sleep, logs }) => {
  console.log('API?', await ev('typeof window.api'));
  console.log('banner/before', await ev('document.querySelector("#banner").textContent + " | rows=" + document.querySelectorAll("li.task").length'));
  // nhập cấu hình giống người dùng
  await ev(`document.querySelector('#s-url').value='http://127.0.0.1:5180'; document.querySelector('#s-token').value='test-token'; document.querySelector('#set-form').requestSubmit(); 1`);
  await sleep(2500);
  console.log('settings msg', await ev('document.querySelector("#s-msg").textContent'));
  await ev('document.querySelector("nav button[data-tab=tasks]").click(); 1');
  await sleep(500);
  console.log('after save', await ev('document.querySelector("#banner").textContent + " | rows=" + document.querySelectorAll("li.task").length'));
  await shot('D:/crow-AI/YouTrackApp/scripts/e2e/shot-tasks.png');
  // tạo task có hạn
  await ev('document.querySelector("nav button[data-tab=new]").click(); 1'); await sleep(800);
  await ev(`document.querySelector('#n-summary').value='Task thử'; document.querySelector('#n-due').value='2026-12-12'; document.querySelector('#new-form').requestSubmit(); 1`);
  await sleep(1500);
  console.log('create msg', await ev('document.querySelector("#n-msg").textContent'));
};
