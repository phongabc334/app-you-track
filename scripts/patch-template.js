const fs = require('fs');
const rd = f => fs.readFileSync(f, 'utf8');
let y = rd('src/youtrack.js');
y = y.replace("  // Đặt/xóa hạn bằng cách ghi thẳng", `  // Mô tả mẫu của dự án: giống web, tạo một draft rỗng (workflow của công ty tự điền mô tả/field mặc định), đọc rồi xóa draft đó.
  async draftTemplate(projectId) {
    const d = await this.req('/users/me/drafts', {
      method: 'POST', query: { fields: 'id,description' }, body: { project: { id: projectId } },
    });
    try { return d.description || ''; }
    finally { if (d?.id) await this.req('/issues/' + d.id, { method: 'DELETE' }).catch(e => log.error('draft', 'Không xóa được draft tạm ' + d.id + ': ' + e.message)); }
  }

  // Đặt/xóa hạn bằng cách ghi thẳng`);
fs.writeFileSync('src/youtrack.js', y);
let m = rd('src/main.js');
m = m.replace("ipcMain.handle('projects:fields'", "ipcMain.handle('projects:template', (_e, id) => client().draftTemplate(id).catch(() => ''));\nipcMain.handle('projects:fields'");
fs.writeFileSync('src/main.js', m);
let p = rd('src/preload.js');
p = p.replace("  projectFields: call('projects:fields'),", "  projectFields: call('projects:fields'),\n  projectTemplate: call('projects:template'),");
fs.writeFileSync('src/preload.js', p);
let a = rd('src/renderer/app.js');
// theo dõi mô tả tự điền
a = a.replace("const BUG_TEMPLATE =", "let projTemplate = '', autoDesc = ''; // mô tả mẫu của dự án (lấy từ draft của YouTrack) và đoạn đang được app tự điền\nconst BUG_TEMPLATE =");
a = a.replace("    if (descEd.isEmpty()) descEd.setMarkdown(BUG_TEMPLATE);\n  }", "    setAutoDesc(BUG_TEMPLATE);\n  } else setAutoDesc(projTemplate);");
a = a.replace("// Gợi ý theo Loại việc / dự án (Bug, việc cha, GAME)", `// Điền mô tả mẫu nếu ô mô tả đang trống hoặc vẫn là đoạn app điền trước đó (người dùng chưa sửa gì)
function setAutoDesc(text) {
  const cur = descEd.getMarkdown().trim();
  if (cur && cur !== autoDesc.trim()) return;
  descEd.setMarkdown(text);
  autoDesc = text;
}

// Gợi ý theo Loại việc / dự án (Bug, việc cha, GAME)`);
a = a.replace("    newMe = me;\n    projFields = fields;", "    newMe = me;\n    projFields = fields;\n    projTemplate = '';\n    api.projectTemplate($('#n-project').value).then(t => { projTemplate = t || ''; refreshHint(); }).catch(() => {}); // mô tả mẫu như web, tải song song");
fs.writeFileSync('src/renderer/app.js', a);
console.log('ok');
