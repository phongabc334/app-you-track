const fs = require('fs');
let y = fs.readFileSync('src/youtrack.js', 'utf8');
const s = y.indexOf("    if (!list.length) { // dự án chưa có task nào");
const e = y.indexOf("    const out = [];", s);
if (s < 0 || e < 0) throw new Error('không tìm thấy đoạn cần thay');
y = y.slice(0, s) + `    if (!list.length) list = await this.fieldsFromDraft(projectId, PCF);
` + y.slice(e);
y = y.replace("  // Mô tả mẫu của dự án:", `  // Dự án chưa có task nào để lấy mẫu: dùng draft tạm. Workflow chỉ hiện field hợp với Loại việc/Trạng thái hiện tại
  // (vd. Mức độ lỗi chỉ khi là Bug), nên thử lần lượt từng Loại việc và Trạng thái rồi gộp lại để form có đủ field.
  async fieldsFromDraft(projectId, PCF) {
    const hit = draftFieldsCache.get(projectId);
    if (hit && Date.now() - hit.at < 10 * 60e3) return hit.list;
    const FIELDS = 'id,customFields(name,value(name,login),projectCustomField(' + PCF + '))';
    const d = await this.req('/users/me/drafts', { method: 'POST', body: { project: { id: projectId } }, query: { fields: FIELDS } });
    const byName = new Map();
    const take = (draft, first) => {
      for (const c of draft.customFields || []) {
        if (!c.projectCustomField || byName.has(c.name)) continue;
        const v = [].concat(c.value ?? []).filter(Boolean);
        byName.set(c.name, { ...c.projectCustomField, defaultValues: first && v.length ? v : c.projectCustomField.defaultValues });
      }
    };
    try {
      take(d, true);
      const optionsOf = n => (byName.get(n)?.bundle?.values || []).map(v => v.name);
      const stateName = [...byName.values()].find(f => f.field?.fieldType?.id === 'state[1]')?.field.name;
      const tries = [
        ...optionsOf('Loại việc').map(v => ['Loại việc', 'SingleEnumIssueCustomField', v]),
        ...(stateName ? optionsOf(stateName).map(v => [stateName, 'StateIssueCustomField', v]) : []),
      ];
      for (const [name, $type, value] of tries) {
        try {
          const r = await this.req('/issues/' + d.id, { method: 'POST', query: { fields: FIELDS }, body: { customFields: [{ name, $type, value: { name: value } }] } });
          take(r, false);
        } catch (e) { log.warn('draft', \`Không thử được \${name}=\${value}: \${e.message}\`); }
      }
    } finally { if (d?.id) await this.req('/issues/' + d.id, { method: 'DELETE' }).catch(() => {}); }
    const list = [...byName.values()];
    draftFieldsCache.set(projectId, { at: Date.now(), list });
    return list;
  }

  // Mô tả mẫu của dự án:`);
y = y.replace("let reqSeq = 0;", "let reqSeq = 0;\nconst draftFieldsCache = new Map(); // projectId -> { at, list }");
fs.writeFileSync('src/youtrack.js', y);
