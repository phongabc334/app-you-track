// Test bộ soạn thảo: bộ chuyển đổi (không ghi) + GHI THẬT 1 task [TEST app] (Bug, không Estimation) và comment/reaction. Xóa bằng delete-test.js.
module.exports = async ({ ev, sleep }) => {
  const q = s => `document.querySelector('${s}')`;
  await sleep(4000);
  const conv = JSON.parse(await ev(`JSON.stringify((()=>{
    const rt = md => { const d=document.createElement('div'); d.innerHTML=Ed.mdToHtml(md); return Ed.htmlToMd(d); };
    return {
      rt1: rt('**đậm** và *nghiêng* ~~gạch~~ \`code\`'),
      rt2: rt('1. một\\n2. hai\\n\\n- a\\n- b'),
      rt3: rt('> trích dẫn\\n\\nđoạn [link](https://a.com/x)'),
      rt4: rt('\`\`\`\\nlet a = 1 < 2;\\n\`\`\`'),
      xss: Ed.mdToHtml('<img src=x onerror=alert(1)> [x](javascript:alert(1)) <script>1</script>'),
      mention: Ed.mdToHtml('chào @phonglh nhé'),
    }; })())`));
  console.log(conv);
  // tạo Bug không Estimation qua UI
  await ev('document.querySelector("nav button[data-tab=new]").click(); 1'); await sleep(4500);
  const setSel = (l, v) => `(()=>{const c=[...document.querySelectorAll('#n-fields label')].find(x=>x.firstChild.textContent.startsWith('${l}')).querySelector('select,input'); ${v ? `c.value='${v}'` : `c.selectedIndex=[...c.options].findIndex(o=>o.value)`}; c.dispatchEvent(new Event('change'));})()`;
  await ev(`${q('#n-summary')}.value='[TEST app] bug không estimation + editor'`);
  await ev(setSel('Loại việc', 'Bug')); await sleep(500);
  console.log('mẫu bug:', await ev(`${q('#n-desc-box .ed-vis')}.innerText.slice(0,60)`));
  console.log('nhãn Estimation:', await ev(`[...document.querySelectorAll('#n-fields label')].find(x=>x.firstChild.textContent.startsWith('Estimation')).firstChild.textContent`));
  for (const l of ['Mức độ lỗi', 'Môi trường lỗi', 'QA phụ trách']) await ev(setSel(l));
  await ev(`(()=>{const c=[...document.querySelectorAll('#n-fields label')].find(x=>x.firstChild.textContent.startsWith('Hạn')).querySelector('input'); c.value='2026-12-29T10:00';})()`);
  await ev(`${q('#new-form')}.requestSubmit(); 1`); await sleep(7000);
  console.log('kết quả:', await ev(`${q('#n-msg')}.textContent + ' | lỗi: ' + (${q('#n-errors')}.hidden ? '(không)' : ${q('#n-errors')}.textContent)`));
};
