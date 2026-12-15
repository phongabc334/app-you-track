(async () => {
  for (let i = 0; i < 80; i++) {
    const l = await (await fetch('http://127.0.0.1:9333/json')).json();
    if (l.some(p => p.url.includes('alert.html'))) { console.log('popup xuất hiện sau', i * 3, 's'); return; }
    await new Promise(r => setTimeout(r, 3000));
  }
  console.log('KHÔNG có popup');
})();
