// Kiểm thử đổi avatar: chọn ảnh lớn đầy nhiễu → nén dưới 50 KB → tải lên (chạy cùng mock-board.js).
const assert = require('assert');
module.exports = async ({ ev, sleep }) => {
  const ok = (a, b, name) => { assert.deepStrictEqual(a, b, name); console.log('  ✓ ' + name); };
  const last = () => fetch('http://127.0.0.1:5181/api/__last-avatar', { headers: { Authorization: 'Bearer test-token' } }).then(r => r.json()); // CSP chặn fetch từ giao diện nên hỏi từ phía Node
  const until = async (expr, what) => { for (let i = 0; i < 60; i++) { if (await ev(expr) === true) return; await sleep(150); } throw new Error('Chờ quá lâu: ' + what); };
  await ev(`api.saveSettings({baseUrl:'http://127.0.0.1:5181',token:'test-token',dueField:'Hạn',stateField:'Trạng thái'}).then(()=>1)`);
  await ev('document.querySelector("header nav button[data-tab=settings]").click();document.querySelector("#tab-settings .setnav [data-sec=avatar]").click();1');
  await sleep(500);
  ok(await ev('!document.querySelector(".sset[data-sec=avatar]").hidden && document.querySelector("#av-save").disabled'), true, 'tab Ảnh đại diện hiện, nút Lưu bị khóa khi chưa chọn ảnh');
  ok(await ev('document.querySelector("#av-now").textContent.length>0'), true, 'ảnh hiện tại hiện chữ cái khi chưa có ảnh');

  // ảnh gốc 1600×1000 đầy nhiễu (khó nén) dạng PNG, nặng cả MB
  const big = await ev(`(async()=>{const c=document.createElement('canvas');c.width=1600;c.height=1000;const g=c.getContext('2d'),d=g.createImageData(1600,1000);for(let i=0;i<d.data.length;i+=4){d.data[i]=Math.random()*255;d.data[i+1]=Math.random()*255;d.data[i+2]=Math.random()*255;d.data[i+3]=255}g.putImageData(d,0,0);const b=await new Promise(r=>c.toBlob(r,'image/png'));const dt=new DataTransfer();dt.items.add(new File([b],'noise.png',{type:'image/png'}));const i=document.querySelector('#av-file');i.files=dt.files;i.dispatchEvent(new Event('change'));return b.size})()`);
  assert.ok(big > 1e6); console.log('  ảnh gốc ' + Math.round(big / 1024) + ' KB');
  await until('!document.querySelector("#av-save").disabled', 'nén xong');
  const info = await ev('document.querySelector("#av-info").textContent');
  console.log('  ' + info);
  ok(await ev('!document.querySelector("#av-new-box").hidden'), true, 'có ảnh xem trước');

  await ev('document.querySelector("#av-save").click();1');
  await until('document.querySelector("#av-save").disabled && document.querySelector("#av-info").textContent.length>0 && !/Đang|Compress/.test(document.querySelector("#av-info").textContent) && document.querySelector("#av-new-box").hidden', 'lưu xong');
  const sent = await last();
  ok(sent.type, 'urlavatar', 'gửi đúng kiểu urlavatar');
  assert.ok(/^data:image\/jpeg;base64,/.test(sent.dataUri));
  const bytes = Buffer.from(sent.dataUri.split(',')[1], 'base64').length;
  console.log('  ảnh gửi lên: ' + Math.round(bytes / 1024 * 10) / 10 + ' KB');
  ok(bytes <= 50 * 1024, true, 'ảnh gửi lên dưới 50 KB');
  ok(await ev('document.querySelector("#av-info").textContent'), 'Đã đổi ảnh đại diện.', 'báo đổi thành công');

  await ev('window.confirm=()=>true;document.querySelector("#av-gravatar").click();1'); await sleep(600);
  ok((await last()).type, 'gravatar', 'Dùng Gravatar');
  await ev('document.querySelector("#av-default").click();1'); await sleep(600);
  ok((await last()).type, 'defaultavatar', 'Về ảnh mặc định');
  console.log('✅ đổi avatar đạt');
};
