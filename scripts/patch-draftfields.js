const fs = require('fs');
let y = fs.readFileSync('src/youtrack.js', 'utf8');
y = y.replace("      list = (issues[0]?.customFields || []).map(c => c.projectCustomField).filter(Boolean);\n    }",
`      list = (issues[0]?.customFields || []).map(c => c.projectCustomField).filter(Boolean);
    }
    if (!list.length) { // dự án chưa có task nào để lấy mẫu: lấy field từ draft tạm (cách web làm), kèm giá trị mặc định do workflow đặt
      const d = await this.req('/users/me/drafts', {
        method: 'POST', body: { project: { id: projectId } },
        query: { fields: 'id,customFields(value(name,login),projectCustomField(' + PCF + '))' },
      });
      try {
        list = (d.customFields || []).filter(c => c.projectCustomField).map(c => {
          const v = [].concat(c.value ?? []).filter(Boolean);
          return { ...c.projectCustomField, defaultValues: v.length ? v : c.projectCustomField.defaultValues };
        });
      } finally { if (d?.id) await this.req('/issues/' + d.id, { method: 'DELETE' }).catch(() => {}); }
    }`);
fs.writeFileSync('src/youtrack.js', y);
