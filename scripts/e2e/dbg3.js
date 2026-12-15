module.exports = async ({ ev, sleep }) => {
  await ev('document.querySelector("nav button[data-tab=new]").click(); 1'); await sleep(7000);
  console.log(await ev(`document.querySelector('#n-fields').innerText.slice(0,600).replace(/\\n+/g,' | ')`));
  console.log(await ev(`document.querySelectorAll('#n-fields label').length`));
};
