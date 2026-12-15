const { app } = require('electron');
console.log('start');
app.whenReady().then(async () => { console.log('ready'); const store = require('../../src/store'); const cfg = store.load(); console.log('cfg', !!cfg.baseUrl, !!store.getToken(cfg)); app.quit(); });
