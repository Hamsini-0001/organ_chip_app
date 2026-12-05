// Run history saved in this browser (localStorage).


export const runs=[];
try{const s=localStorage.getItem('ooc-runs-v2');if(s){const a=JSON.parse(s);if(Array.isArray(a))runs.push(...a);}}catch(e){}
export function saveRun(sim,name){
  const st=sim.stats;if(!st||st.n<10)return;
  runs.unshift({name,dur:st.n,tir:st.ok/st.n,alerts:st.alerts,first:st.first,viab:st.minViab,ai:st.aiN/st.n,at:Date.now()});
  runs.length=Math.min(runs.length,20);
  try{localStorage.setItem('ooc-runs-v2',JSON.stringify(runs));}catch(e){}
}
