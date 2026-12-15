// CHỈ ĐỌC + kiểm tra giao diện: không tạo/sửa gì trên YouTrack thật.
module.exports = async ({ ev, shot, sleep }) => {
  await sleep(5000);
  console.log('banner:', await ev('document.querySelector("#banner").hidden ? "(không có lỗi)" : document.querySelector("#banner").textContent'));
  console.log('mặc định rows =', await ev('document.querySelectorAll("li.task").length'), '| empty msg hiện =', await ev('!document.querySelector("#empty").hidden'));
  await ev('document.querySelector("#showdone").click(); 1'); await sleep(2500);
  console.log('tick "cả task đã xong": rows =', await ev('document.querySelectorAll("li.task").length'));
  console.log(await ev('[...document.querySelectorAll("li.task")].map(l=>l.querySelector(".key").textContent+" | state="+l.querySelector("select").value+" | due="+l.querySelector("input[type=date]").value).join("\\n")'));
  console.log('test kết nối:', await ev('document.querySelector("nav button[data-tab=settings]").click(), document.querySelector("#s-token").value="", api.testConnection({baseUrl:document.querySelector("#s-url").value,token:"",dueField:"Due Date"}).catch(e=>"LỖI "+e.message)'));
  console.log('test kết nối (Hạn):', await ev('api.testConnection({baseUrl:document.querySelector("#s-url").value,token:"",dueField:"Hạn"})'));
  await ev('document.querySelector("nav button[data-tab=tasks]").click(); 1');
  await shot('D:/crow-AI/YouTrackApp/scripts/e2e/shot-real2.png');
};
