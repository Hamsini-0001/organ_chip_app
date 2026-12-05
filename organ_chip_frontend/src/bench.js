// Scenario comparison: headless runs with AI control off and on.

import { SCEN, createSim, getRandom, setRandom } from './sim.js';
import { mulberry } from './util.js';

export const BENCH={rows:null,running:false};
function benchOne(key,ai,reps){
  const old=getRandom(),out={inr:0,pH:0,viab:0,rec:0,first:0,nf:0};
  try{
    for(let i=0;i<reps;i++){
      setRandom(mulberry(5000+i*17+(ai?1:0)));
      const sim=createSim({p:{},ai});sim.warm(60);Object.assign(sim.P,SCEN[key].p);sim.run(180);
      const s=sim.stats;out.inr+=s.ok/s.n;out.pH+=s.worstPH;out.viab+=s.minViab;out.rec+=sim.recovered()?1:0;
      if(s.first!=null){out.first+=s.first;out.nf++;}
    }
  }finally{setRandom(old);}
  return {inr:out.inr/reps,pH:out.pH/reps,viab:out.viab/reps,rec:out.rec,reps,first:out.nf?out.first/out.nf:null};
}
export function runBench(onProgress,onDone){
  BENCH.running=true;BENCH.rows=[];
  const keys=Object.keys(SCEN);let i=0;
  (function next(){
    if(i>=keys.length){BENCH.running=false;onDone();return;}
    const k=keys[i++];
    BENCH.rows.push({key:k,label:SCEN[k].label,off:benchOne(k,false,3),on:benchOne(k,true,3)});
    onProgress(i,keys.length);
    setTimeout(next,0);
  })();
}

