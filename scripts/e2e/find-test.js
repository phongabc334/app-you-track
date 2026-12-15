module.exports = async ({ ev, sleep }) => {
  console.log(await ev(`(async()=>{const r=await api.queryTasks('project: AI summary: {[TEST app]}'); return JSON.stringify((r.tasks||r).map(t=>t.key+' '+t.summary+' est='+t.estMin))})()`));
};
