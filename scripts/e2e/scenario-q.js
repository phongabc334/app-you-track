module.exports = async ({ ev, sleep }) => {
  await sleep(4000);
  for (const q of ['project: {AI} #Unresolved', 'project: AI #Unresolved', 'project: {AI}', '#Unresolved']) console.log(q, '=>', await ev(`api.queryTasks(${JSON.stringify(q)}).then(l=>l.length+': '+l.slice(0,4).map(t=>t.key+'['+t.state+']').join(',')).catch(e=>'LỖI '+e.message.slice(0,100))`));
};
