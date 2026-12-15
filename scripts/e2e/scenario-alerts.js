// CHỈ ĐỌC: đọc nội dung popup cảnh báo hiện ra từ dữ liệu thật.
module.exports = async ({ ev, sleep }) => {
  await sleep(2500);
  console.log(await ev(`[...document.querySelectorAll('.card')].map(c=>'■ '+c.querySelector('.title').textContent+'\\n   '+c.querySelector('.body').textContent.replace(/\\n/g,'\\n   ')+'\\n   nút: '+[...c.querySelectorAll('.btns button')].map(b=>b.textContent).join(' | ')).join('\\n')`));
};
