module.exports = async ({ ev, sleep }) => {
  await sleep(4000);
  console.log('box:', await ev('document.querySelector("#n-fields").textContent.slice(0,300)'));
  console.log('fields:', await ev('api.listProjects().then(p=>api.projectFields(p[0].id)).then(f=>JSON.stringify(f).slice(0,1500)).catch(e=>"LỖI "+e.message)'));
};
