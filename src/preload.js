const { contextBridge, ipcRenderer } = require('electron');
const call = ch => (...a) => ipcRenderer.invoke(ch, ...a);

contextBridge.exposeInMainWorld('api', {
  getSettings: call('settings:get'),
  saveSettings: call('settings:save'),
  testConnection: call('settings:test'),
  getTasks: call('tasks:get'),
  refresh: call('tasks:refresh'),
  queryTasks: call('tasks:query'),
  markDone: call('tasks:done'),
  setDue: call('tasks:setDue'),
  setState: call('tasks:setState'),
  createTask: call('tasks:create'),
  taskDetail: call('tasks:detail'),
  addComment: call('tasks:comment'),
  updateComment: call('comment:update'),
  deleteComment: call('comment:delete'),
  addReaction: call('comment:react'),
  removeReaction: call('comment:unreact'),
  listProjects: call('projects:list'),
  projectFields: call('projects:fields'),
  getMe: call('me:get'),
  listStates: call('states:list'),
  openUrl: call('open:url'),
  onTasks: cb => ipcRenderer.on('tasks:update', (_e, d) => cb(d)),
});
