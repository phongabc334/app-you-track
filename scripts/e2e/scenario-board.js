// Kiểm thử tab Bảng + chữ đậm của trình soạn thảo (chạy cùng mock-board.js). Ảnh lưu vào $SHOTS nếu có.
const assert = require('assert');
module.exports = async ({ ev, shot, sleep, logs, send }) => {
  const pic = n => process.env.SHOTS && shot(process.env.SHOTS + '/' + n + '.png');
  const until = async (expr, what) => { for (let i = 0; i < 50; i++) { if (await ev(expr) === true) return; await sleep(150); } throw new Error('Chờ quá lâu: ' + what); };
  const ok = (a, b, name) => { assert.deepStrictEqual(a, b, name); console.log('  ✓ ' + name); };
  const board = () => ev(`Object.fromEntries([...document.querySelectorAll('.b-col')].map(c=>[c.getAttribute('aria-label'),[...c.querySelectorAll('.b-card')].map(x=>x.dataset.key)]))`);
  const drag = (key, to) => ev(`(()=>{const c=document.querySelector('.b-card[data-key="${key}"]'),s=document.querySelector('.b-col[aria-label="${to}"]'),d=new DataTransfer(),f=(t,n)=>t.dispatchEvent(new DragEvent(n,{bubbles:true,cancelable:true,dataTransfer:d}));f(c,'dragstart');f(s,'dragover');f(s,'drop');f(c,'dragend');return 1})()`);
  await ev('window.__asks=[];window.confirm=m=>{__asks.push(m);return true};1');
  await ev(`localStorage.removeItem('board');api.saveSettings({baseUrl:'http://127.0.0.1:5181',token:'test-token',dueField:'Hạn',stateField:'Trạng thái'}).then(()=>1)`);
  await ev('api.getMe().then(m=>{myLogin=m.login;return api.getSettings()}).then(s=>{settings=s;return 1})');

  console.log('Chữ đậm');
  const md = h => ev(`(()=>{const d=document.createElement('div');d.innerHTML=${JSON.stringify(h)};return Ed.htmlToMd(d)})()`);
  ok(await md('<p><b>Mục tiêu: </b>Xử lý</p>'), '**Mục tiêu:** Xử lý', 'dấu cách đưa ra ngoài cặp **');
  ok(await md('<p><b>Mục tiêu:</b>Xử lý</p>'), '**Mục tiêu:** Xử lý', 'dính liền sau dấu câu thì thêm dấu cách');
  ok(await md('<p>a<b>b</b>c <i>d</i></p>'), 'a**b**c *d*', 'trường hợp khác giữ nguyên');

  console.log('Bảng');
  await ev('document.querySelector("header nav button[data-tab=board]").click();1');
  await until('document.querySelectorAll(".b-card").length===8', 'bảng tải xong');
  ok(await board(), { New: ['WEB-5', 'APP-6'], 'In Progress': ['WEB-2', 'WEB-1'], Fixed: ['WEB-4'], Testing: ['API-7'], 'On Hold': [], Done: ['WEB-3'], 'Trạng thái khác': ['API-8'] }, 'cột đúng thứ tự, việc xong quá 7 ngày không hiện');
  ok(await ev('document.querySelector("#b-board").hidden'), true, 'bảng cấu hình hỏng bị bỏ qua');
  ok(await ev('[...document.querySelectorAll(".b-card[data-key=WEB-1] .b-chip")].map(x=>x.textContent).some(x=>x==="1/2 task con")'), true, 'đếm task con');
  await pic('board-light');

  await drag('WEB-2', 'Testing'); await until('!!document.querySelector(".b-col[aria-label=Testing] [data-key=WEB-2]:not(.saving)")', 'WEB-2 sang Testing');
  console.log('  ✓ kéo sang cột một trạng thái');
  await drag('WEB-4', 'Done'); await until('document.querySelector("#bdlg").open', 'hộp chọn trạng thái');
  ok(await ev('[...document.querySelectorAll(".bd-opt")].map(b=>b.textContent)'), ['Done', 'Closed', 'Cancelled'], 'cột nhiều trạng thái thì hỏi');
  await pic('board-choose');
  await ev('document.querySelectorAll(".bd-opt")[1].click();1'); await until('!!document.querySelector(".b-col[aria-label=Done] [data-key=WEB-4]:not(.saving)")', 'WEB-4 sang Closed');
  await drag('WEB-5', 'Testing'); await until('!document.querySelector("#b-msg").hidden', 'báo lỗi');
  ok((await board()).New.includes('WEB-5'), true, 'server từ chối thì thẻ về chỗ cũ');
  ok(/Chưa đủ điều kiện/.test(await ev('document.querySelector("#b-msg").textContent')), true, 'hiện lý do của server');
  await drag('API-7', 'Fixed'); await sleep(500);
  ok([(await board()).Testing.includes('API-7'), /không có trạng thái/.test(await ev('document.querySelector("#b-msg").textContent'))], [true, true], 'dự án không có trạng thái đó thì không chuyển');
  await ev('document.querySelector("[data-key=API-8] .b-more").click();1'); await until('document.querySelector("#bdlg").open', 'nút ⋯');
  ok(await ev('[...document.querySelectorAll(".bd-opt")].map(b=>b.textContent)'), ['New', 'In Progress', 'Testing', 'Closed'], 'nút ⋯ liệt kê trạng thái của dự án');
  await ev('document.querySelector("#bd-cancel").click();1');

  await ev('document.querySelector("#b-mine").click();1'); ok(Object.values(await board()).flat().sort(), ['WEB-1', 'WEB-2', 'WEB-3'], 'lọc Việc của tôi');
  await ev('document.querySelector("#b-mine").click();document.querySelector("#b-proj").value="API";document.querySelector("#b-proj").dispatchEvent(new Event("change"));1'); ok(Object.values(await board()).flat().sort(), ['API-7', 'API-8'], 'lọc dự án');

  ok(await ev('[...document.querySelector("#b-proj").options].map(o=>o.value).sort()'), ['', 'API', 'APP', 'EMP', 'WEB'], 'danh sách có mọi dự án: chưa có việc, ngoài bảng Agile; bỏ dự án lưu trữ');
  await ev('document.querySelector("#b-proj").value="EMP";document.querySelector("#b-proj").dispatchEvent(new Event("change"));1'); ok([Object.values(await board()).flat(), await ev('document.querySelector("#b-proj").value')], [[], 'EMP'], 'chọn dự án chưa có việc thì bảng trống, không nhảy về Tất cả');

  await ev('document.querySelector("#b-proj").value="";document.querySelector("#b-proj").dispatchEvent(new Event("change"));1');
  await drag('WEB-2', 'Done'); await until('document.querySelector("#bdlg").open', 'chọn Done'); await ev('document.querySelector(".bd-opt").click();1');
  await until('!!document.querySelector(".b-col[aria-label=Done] [data-key=WEB-2]:not(.saving)")', 'WEB-2 sang Done');
  const tags = key => ev(`[...document.querySelectorAll(".b-card[data-key=${key}] .b-chip[data-tone]")].map(x=>x.textContent)`);
  ok([await tags('WEB-2'), await tags('WEB-3'), await tags('WEB-1'), await tags('API-8')], [['Done'], ['Closed'], ['In Progress'], ['Blocked']], 'cột nhiều trạng thái: thẻ nào cũng ghi trạng thái, kể cả vừa kéo sang');
  await pic('board-states');
  await drag('WEB-2', 'Testing'); await until('!!document.querySelector(".b-col[aria-label=Testing] [data-key=WEB-2]:not(.saving)")', 'WEB-2 về Testing');

  console.log('Lọc theo người');
  await ev('document.querySelector("#b-proj").value="";document.querySelector("#b-proj").dispatchEvent(new Event("change"));1');
  const faces = () => ev('[...document.querySelectorAll("#b-people button")].map(b=>b.classList.contains("b-dots")?"…":b.title)');
  ok(await faces(), ['Demo User', 'Lê Chi', 'Trần Bình'], 'đủ chỗ thì hiện hết, không có nút …');
  await ev('document.querySelector("#b-people").style.maxWidth="76px";dispatchEvent(new Event("resize"));1'); await sleep(300);
  ok(await faces(), ['Demo User', '…'], 'thiếu chỗ thì hiện nút …');
  await ev('document.querySelector(".b-dots").click();1'); await sleep(100);
  ok(await ev('[document.querySelector("#b-more-people").matches(":popover-open"),...[...document.querySelectorAll(".b-person")].map(b=>b.querySelector("span:not(.b-av)").textContent+" "+b.querySelector("small").textContent)]'), [true, 'Lê Chi 2 việc mở', 'Trần Bình 2 việc mở'], 'bấm … hiện những người còn lại kèm số việc');
  await ev('document.querySelector(".b-person").click();1'); await sleep(100);
  ok([await faces(), Object.values(await board()).flat().sort(), await ev('document.querySelector("#b-more-people").matches(":popover-open")')], [['Lê Chi', '…'], ['APP-6', 'WEB-5'], false], 'chọn người trong danh sách thì lọc, người đó hiện ra ngoài');
  await ev('document.querySelector("#b-people .b-face").click();document.querySelector("#b-people").style.maxWidth="";dispatchEvent(new Event("resize"));document.querySelector("#b-proj").value="API";document.querySelector("#b-proj").dispatchEvent(new Event("change"));1'); await sleep(300);

  console.log('Tạo task từ bảng');
  await ev('document.querySelector("#b-new").click();1'); await until('document.querySelector("#ndlg").open && document.querySelectorAll("#ndlg #n-fields label").length===10 && document.querySelector("#n-project").value==="API"', 'form trong hộp, đúng dự án');
  await sleep(1200); await pic('board-create');
  await ev('document.querySelector("#nd-close").click();1'); await sleep(100); ok(await ev('!!document.querySelector("#tab-new #new-form")'), true, 'đóng thì form về tab Tạo task');
  await ev('document.querySelector("#b-new").click();1'); await sleep(800);
  const labels = () => ev('[...document.querySelectorAll("#n-fields > label")].filter(l=>l.offsetParent).map(l=>l.firstChild.nodeValue.replace(" *",""))');
  const set = (n, v) => ev(`(()=>{const c=ctl(${JSON.stringify(n)});c.value=${JSON.stringify(v)};c.dispatchEvent(new Event('change'));return 1})()`);
  const base = ['Loại việc', 'Assignee', 'Hạn', 'Estimation', 'Trạng thái'], auto = ['Hạn lúc giao'];
  ok(await labels(), [...base, ...auto], 'loại Task: ẩn field của Bug, field hệ thống tự điền hiện thẳng ở cuối');
  await set('Loại việc', 'Bug'); ok(await labels(), [...base, 'Mức độ lỗi', 'Môi trường lỗi', ...auto], 'loại Bug: hiện thêm Mức độ lỗi, Môi trường lỗi');
  await pic('create-bug');
  await set('Mức độ lỗi', 'Cao');
  await set('Trạng thái', 'In Progress'); ok((await labels()).includes('Ngoài kế hoạch'), true, 'đổi Trạng thái cũng hiện field theo điều kiện'); await set('Trạng thái', 'New');
  const due = () => ev('ctl("Hạn").value'), plain = await due();
  await ev('(c=>{c.value="5h";c.dispatchEvent(new Event("input"));return 1})(ctl("Estimation"))'); const byEst = await due();
  await set('Loại việc', 'Feature'); ok(await labels(), [...base.filter(n => n !== 'Estimation'), ...auto], 'loại Feature: không có Estimation');
  ok([byEst !== plain, await due(), await ev('readFields().find(f=>f.name==="Estimation").value')], [true, plain, null], 'Feature: Estimation đã gõ không được gửi, Hạn trở về mặc định');
  await set('Loại việc', 'Task'); ok([await labels(), await due()], [[...base, ...auto], byEst], 'về Task thì Estimation hiện lại');
  await ev('(c=>{c.value="";c.dispatchEvent(new Event("input"));return 1})(ctl("Estimation"))');
  await ev('document.querySelector("#n-fields").lastElementChild.scrollIntoView({block:"end"});1'); await pic('create-task');
  await ev('document.querySelector("#n-summary").value="Task tạo từ bảng công việc";document.querySelector("#new-form .primary").click();1');
  await until('!document.querySelector("#ndlg").open && !!document.querySelector(".b-col[aria-label=New] [data-key=API-10]")', 'task mới lên bảng'); console.log('  ✓ task mới hiện ở cột New');
  const sent = await (await fetch('http://127.0.0.1:5181/api/last-create', { headers: { authorization: 'Bearer test-token' } })).json();
  ok(sent.customFields.map(f => f.name).sort(), ['Assignee', 'Hạn', 'Loại việc', 'Trạng thái'], 'field đang ẩn (Mức độ lỗi đã chọn lúc là Bug) không bị gửi đi');
  await ev('document.querySelector("#b-proj").value="";document.querySelector("#b-proj").dispatchEvent(new Event("change"));1');

  console.log('Lịch sử trong chi tiết');
  const text = sel => ev(`[...document.querySelectorAll("${sel} > *")].map(x=>x.classList.contains("cm")?x.querySelector(".md").textContent.trim():[...x.childNodes].filter(n=>n.nodeName!=="TIME").map(n=>n.textContent).join(" "))`);
  const open = async (key, ready) => { await ev(`document.querySelector("[data-key=${key}]").click();1`); await until(ready, 'mở chi tiết ' + key); };
  await open('WEB-2', 'document.querySelectorAll("#d-history .hs").length>0');
  const rows = await text('#d-history');
  const chat = () => ev('[...document.querySelectorAll("#d-comments > *")].map(x=>x.classList.contains("cm-day")?"— "+x.textContent:(x.classList.contains("mine")?"phải":"trái")+(x.classList.contains("follow")?" gộp":"")+": "+x.querySelector(".md").textContent.trim().slice(0,12))');
  const c = await chat();
  ok(c.filter(x => !x.startsWith('—')), ['trái: Cập nhật giú', 'phải: Đã nhận việc', 'trái: Đổi hạn lần ', 'trái gộp: Lý do dời hạ'], 'comment của mình bên phải, tin liền nhau được gộp');
  ok(c.filter(x => x.startsWith('—')).length >= 2, true, 'chia theo ngày');
  const last = 'document.querySelector("#d-comments > :last-child").getBoundingClientRect().bottom<=document.querySelector("#d-comments").getBoundingClientRect().bottom+1';
  ok(await ev(last), true, 'tin mới nhất không bị khuất');
  ok(rows.filter(r => !/đã đổi Hạn/.test(r)), ['Trần Bình đã tạo task', 'Trần Bình đã thêm Subtask of WEB-1', 'Trần Bình đã đổi Assignee Lê Chi → Demo User', 'Demo User đã đổi Estimation trống → 3h 30m', 'Demo User đã đổi Trạng thái New → In Progress', 'Lê Chi đã đổi Tiêu đề Cập nhật dữ liệu → Cập nhật dữ liệu đơn hàng', 'Demo User đã đổi Trạng thái In Progress → Testing', 'Demo User đã đổi Trạng thái Testing → Done', 'Demo User đã đổi Trạng thái Done → Testing'], 'khung phải là lịch sử, có lần kéo thẻ vừa rồi, ẩn field tự điền');
  ok(/đã đổi Hạn .+\/\d{4} \d\d:\d\d → .+\/\d{4} 23:00$/.test(rows.find(r => /Hạn/.test(r))), true, 'hạn hiện dạng ngày giờ');
  ok(await ev('[...document.querySelectorAll("#d-history time")].every(t=>/\\d\\d:\\d\\d$/.test(t.textContent))'), true, 'dòng nào cũng có thời gian');
  ok(await ev('(b=>b.scrollHeight-b.scrollTop-b.clientHeight<2)(document.querySelector("#d-history"))'), true, 'mở ra là thấy dòng mới nhất');
  ok(await ev('(r=>r("#d-comments").right<r("#d-history").left && r("#d-desc").right<r("#d-meta").left && r("#d-comment-form").right<r("#d-history").left && r("#d-desc").bottom<r("#d-comments").top && r("#d-meta").bottom<r("#d-history").top)(s=>document.querySelector(s).getBoundingClientRect())'), true, 'trái: mô tả rồi comment; phải: thông tin rồi lịch sử');
  await pic('detail-history');
  await ev('commentEd.setMarkdown("dòng 1\\n\\ndòng 2\\n\\ndòng 3\\n\\ndòng 4");1'); await sleep(200);
  ok(await ev(last), true, 'ô viết cao lên thì tin cuối vẫn thấy');
  await ev('commentEd.setMarkdown("Mình làm xong rồi");document.querySelector("#d-send").click();document.querySelector("#d-send").click();1');
  await until('/Mình làm xong rồi/.test(document.querySelector("#d-comments > :last-child").textContent)', 'comment vừa gửi'); await sleep(300);
  ok([(await chat()).filter(x => /Mình làm/.test(x)), await ev('commentEd.isEmpty()'), await ev(last)], [['phải: Mình làm xon'], true, true], 'gửi xong hiện ngay, bấm hai lần không bị trùng, ô viết trống lại');
  ok(await ev('[...document.querySelectorAll(".cm-edited")].map(x=>x.closest(".cm").querySelector(".md").textContent.trim().slice(0,5))'), ['Lý do'], 'tin gộp vẫn báo đã sửa');
  ok(await ev('[...document.querySelectorAll("#d-comments .cm")].map(x=>x.querySelectorAll(".cm-acts button").length)'), [1, 3, 1, 1, 3], 'chỉ sửa, xoá được comment của mình');
  await ev('document.querySelector("#d-comments > :last-child .cm-acts button:nth-child(2)").click();1'); await sleep(200);
  ok(await ev('/Mình làm xong rồi/.test(document.querySelector("#d-comments .ed .ed-vis").textContent) && document.querySelector("#d-comments").scrollWidth<=document.querySelector("#d-comments").clientWidth'), true, 'sửa ngay trong khung hội thoại');
  await pic('detail-edit');
  await ev('document.querySelector("#d-close").click();1');
  await open('WEB-4', '/Không đọc được lịch sử/.test(document.querySelector("#d-history").textContent)');
  ok(await ev('document.querySelectorAll("#d-meta .f").length>3 && /Chưa có comment/.test(document.querySelector("#d-comments").textContent)'), true, 'lịch sử lỗi thì phần còn lại vẫn hiện');
  await ev('document.querySelector("#d-close").click();1');

  console.log('Khoá màn dưới khi mở hộp thoại');
  await ev('document.querySelector("main").style.minHeight="3000px";scrollTo(0,200);1'); await sleep(200);
  const wheel = async (x, y) => { await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x, y, deltaX: 0, deltaY: 400 }); await sleep(400); return ev('scrollY'); };
  const wide = await ev('document.querySelector("header").clientWidth');
  for (const [btn, dlg, shut] of [['[data-key=WEB-1]', '#detail', '#d-close'], ['#b-new', '#ndlg', '#nd-close']]) {
    await ev(`document.querySelector("${btn}").click();1`); await until(`document.querySelector("${dlg}").open`, 'mở ' + dlg); await sleep(500);
    const inside = await ev(`(r=>[r.left+r.width/2,r.top+30])(document.querySelector("${dlg}").getBoundingClientRect())`);
    ok([await wheel(5, 300), await wheel(...inside), await ev('document.querySelector("header").clientWidth')], [200, 200, wide], dlg + ': lăn chuột ở nền mờ và trong hộp, màn dưới đứng yên, không giật ngang');
    await ev(`document.querySelector("${shut}").click();1`); await sleep(200);
  }
  ok(await wheel(300, 300) > 200, true, 'đóng hộp thì cuộn lại bình thường');
  await ev('document.querySelector("main").style.minHeight="";scrollTo(0,0);1');

  for (const fs of ['14px', '18px']) { await ev(`document.documentElement.style.setProperty('--fs','${fs}');1`); await sleep(150); ok(await ev('document.documentElement.scrollWidth<=innerWidth && document.querySelector("header").scrollWidth<=innerWidth'), true, 'không tràn ngang, chữ ' + fs + ', rộng ' + await ev('innerWidth')); }
  await ev(`document.documentElement.style.removeProperty('--fs');document.documentElement.dataset.theme='dark';1`); await sleep(200); await pic('board-dark');
  await ev(`document.documentElement.dataset.theme='light';1`);
  ok(logs.filter(l => l.startsWith('EXC')), [], 'không có lỗi JavaScript');
  console.log('✅ tab Bảng đạt');
};
