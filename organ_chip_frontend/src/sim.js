// Simulation model: constants, fault scenarios and createSim() (physics, rule layer, AI controller). No DOM code in this file.

import { C, fit } from './charts.js';
import { runs } from './history.js';
import { $, clamp } from './util.js';

let rnd=Math.random;
function gauss(){let u=0,v=0;while(!u)u=rnd();while(!v)v=rnd();return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*v);}
const DT=0.25, KK=0.0004, PROD=0.001, CONS=0.008, PHIN=7.45, MU=0.78e-3;
export const TOP={w:1.0,h:0.3,L:12}, BOT={w:0.5,h:0.3,L:12};          // mm
const G1=1/(1/(TOP.w*Math.pow(TOP.h,3))), G2=1/(1/(BOT.w*Math.pow(BOT.h,3))), G0=G1+G2;   // parallel-plate conductance, arbitrary units
const hyd=occl=>{const g1=G1*Math.pow(1-occl,3),gt=g1+G2;return {Rn:G0/gt,f1:g1/gt};};
export const NOMINAL={base:50,load:1,acid:1,o2:6.9,occl:0,heat:0,bubble:false};
export const CH=['q','T','pH','DO','P'];
export const CHN={q:'Flow',T:'Temperature',pH:'pH',DO:'Oxygen',P:'Pressure'};

export const CLASSES=[
  {id:'normal',label:'Normal operation'},
  {id:'lactate',label:'Lactate surge'},
  {id:'overgrowth',label:'Cell overgrowth'},
  {id:'o2drop',label:'Low O₂ supply'},
  {id:'o2high',label:'O₂ oversupply'},
  {id:'occlusion',label:'Channel occlusion'},
  {id:'heater',label:'Heater drift'},
  {id:'bubbles',label:'Air bubbles'}
];
export const CLS_LABEL={};CLASSES.forEach(c=>CLS_LABEL[c.id]=c.label);
export const SCEN={
  normal:{label:'Normal',note:'Healthy tissue and open channels. Everything should stay in range.',p:{}},
  lactate:{label:'Lactate surge',note:'Cells release five times the usual acid. pH falls unless flow rises.',p:{acid:5}},
  overgrowth:{label:'Cell overgrowth',note:'Metabolic load rises to 4.5×. Oxygen and pH both fall.',p:{load:4.5}},
  o2drop:{label:'Low O₂ supply',note:'The supplied medium carries less oxygen. Flow can only partly correct this.',p:{o2:5.7}},
  o2high:{label:'O₂ oversupply',note:'The supplied medium is over-oxygenated. Lowering flow brings oxygen back into range.',p:{o2:9.0}},
  occlusion:{label:'Channel narrowing',note:'The top channel narrows. Its flow collapses, pressure climbs and flow shifts to the bottom channel.',p:{occl:65}},
  heater:{label:'Heater drift',note:'The heater plate runs 4 °C hot. Flow cannot fix this, so the AI raises alerts.',p:{heat:4}},
  bubbles:{label:'Bubble intrusion',note:'Air bubbles travel down the top channel and interrupt flow until they pass.',p:{bubble:true}}
};
export const FEATS=[
  {k:'ratio',n:'Delivered ÷ commanded flow',d:2},{k:'rsd',n:'Flow volatility',d:3},
  {k:'T',n:'Temperature (°C)',d:1},{k:'dT',n:'Temperature trend (per 15 s)',d:2},
  {k:'pH',n:'pH',d:2},{k:'dpH',n:'pH trend (per 15 s)',d:3},
  {k:'DO',n:'Dissolved O₂ (mg/L)',d:2},{k:'dDO',n:'O₂ trend (per 15 s)',d:2},
  {k:'P',n:'Pressure (kPa)',d:1},{k:'eff',n:'Pump effort (command ÷ baseline)',d:2}
];

function regress(arr,n){
  const L=arr.length;if(L<n)return 0;
  let sx=0,sy=0,sxy=0,sxx=0;
  for(let i=0;i<n;i++){const y=arr[L-n+i];sx+=i;sy+=y;sxy+=i*y;sxx+=i*i;}
  return (n*sxy-sx*sy)/(n*sxx-sx*sx);
}

export function createSim(o){
  o=o||{};
  const sim={P:Object.assign({},NOMINAL,o.p||{}),ai:o.ai!==false,ml:o.ml||null,wantFeat:!!o.wantFeat,EV:[],evN:0,why:null,acc:0,nextS:1,t0:0,stats:null};
  const P=sim.P;
  const S=sim.S={t:0,cmd:P.base,q:P.base,T:37,pH:7.40,DO:6.5,occl:0,bub:false,bubS:0,purge:0,P:1.65,vol:0,f1:G1/G0,Rn:1,v1:0,v2:0,v3:0,shear:0,
    viab:1,stress:0,oxy:1,metaAct:1,stab:1,meta:1};
  const H=sim.H={t:[],q:[],cmd:[],T:[],pH:[],DO:[],P:[],sc:[]};
  const M=sim.M={q:P.base,T:37,pH:7.4,DO:6.5,P:1.65,cmd:P.base};
  const A=sim.A={F:{q:P.base,T:37,pH:7.4,DO:6.5,P:1.65},I:0,cap:false,hold:false,limited:false,purgeCd:0,ratios:[],predCd:{T:0,pH:0,DO:0},
    feat:null,sc:0,mlOn:false,mlUp:0,mlDn:0,mlCd:0,probs:null,cls:'normal',clsUp:0,top:'normal',topConf:0,
    ctrlTxt:'Nominal. Flow is at baseline.',trk:{pH:[],T:[],DO:[],q:[]}};
  const FL=sim.FL={bubble:{on:false,up:0,dn:0},occl:{on:false,up:0,dn:0},limit:{on:false,up:0,dn:0}};
  const ST=sim.ST={};CH.forEach(c=>ST[c]={level:0,up:0,dn:0});
  const FC=sim.FC={T:{eta:Infinity,slope:0},pH:{eta:Infinity,slope:0},DO:{eta:Infinity,slope:0}};
  const resetStats=()=>{sim.stats={n:0,ok:0,alerts:0,first:null,peak:0,aiN:0,minViab:1,worstPH:7.4,okHist:[]};};
  resetStats();

  /* --- physics: lumped two-channel hydraulics, first-order pH / O2 / temperature --- */
  function step(dt){
    S.occl+=(P.occl/100-S.occl)*Math.min(1,dt*0.15);
    const h=hyd(S.occl);S.Rn=h.Rn;S.f1=h.f1;
    if(P.bubble&&!S.bub&&rnd()<dt/14){S.bub=true;S.bubS=0;}
    if(S.bub){S.bubS+=Math.max(S.cmd*S.f1,6)/60/TOP.h/TOP.L*dt;if(S.bubS>=1){S.bub=false;S.bubS=0;}}
    if(S.purge>0)S.purge-=dt;
    const bf=S.bub?0.1:1;
    const qT=S.cmd/(1+0.6*(S.Rn-1))*bf;
    S.q+=(qT-S.q)*Math.min(1,dt);
    S.T+=((37+P.heat-0.012*(S.q-50))-S.T)*Math.min(1,dt/20);
    S.meta=P.load*Math.pow(2,(S.T-37)/10);
    S.pH+=(-PROD*P.acid*S.meta+KK*S.q*(PHIN-S.pH))*dt;
    S.DO+=(KK*S.q*(P.o2-S.DO)-CONS*S.meta)*dt;
    S.pH=clamp(S.pH,6.4,7.9);S.DO=clamp(S.DO,0.2,10);
    S.P=0.4+0.025*S.cmd*S.Rn+(S.bub?1:0);
    const Q1=S.q*S.f1,Q2=S.q-Q1;
    S.v1=Q1/60/(TOP.w*TOP.h);S.v2=Q2/60/(BOT.w*BOT.h);S.v3=S.v1/(1-S.occl);
    S.shear=6*MU*(Q1/60*1e-9)/(TOP.w*1e-3*Math.pow(TOP.h*1e-3,2))/(1-S.occl);
    S.vol+=S.q*dt/60;
  }

  /* --- simulated biological indicators (not measured biology) --- */
  function bio(){
    const sPH=Math.abs(S.pH-7.4)/0.3,sO=Math.max(0,6.0-S.DO)/3.0,sT=Math.abs(S.T-37)/3,sX=Math.max(0,S.DO-8.2)/2.0;
    S.stress=clamp(Math.sqrt(sPH*sPH+sO*sO+sT*sT+sX*sX),0,1);
    S.oxy=clamp(S.DO/6.5,0,1);
    S.metaAct=S.meta*clamp((S.DO-1)/3,0,1);
    if(S.stress>0.5)S.viab=Math.max(0,S.viab-0.004*(S.stress-0.5)/0.5);
    else if(S.stress<0.3)S.viab=Math.min(1,S.viab+0.002);
    const k=A.trk;k.pH.push(S.pH);k.T.push(S.T);k.DO.push(S.DO);k.q.push(S.q);
    for(const x in k)if(k[x].length>30)k[x].shift();
    const sd=a=>{const m=a.reduce((p,c)=>p+c,0)/a.length;return Math.sqrt(a.reduce((p,c)=>p+(c-m)*(c-m),0)/a.length);};
    if(k.pH.length>=10){
      const v=(sd(k.pH)/0.05+sd(k.T)/0.5+sd(k.DO)/0.5+sd(k.q)/10)/4;
      S.stab=1-clamp(v,0,1);
    }
  }
  sim.tissue=()=>S.viab>=0.9?'Healthy':S.viab>=0.7?'Stressed':S.viab>=0.4?'Injured':'Severe damage';

  /* --- explanations --- */
  function topDev(f){
    if(!sim.ml)return [];
    return sim.ml.featZ(f).map((z,i)=>({i,z})).sort((a,b)=>Math.abs(b.z)-Math.abs(a.z)).slice(0,3).filter(x=>Math.abs(x.z)>2);
  }
  function buildWhy(title,src,trigger){
    const F=A.F,ev=[],ml=[];
    ev.push(`pH ${F.pH.toFixed(2)} (normal 7.30–7.50) · O₂ ${F.DO.toFixed(2)} mg/L (5.5–8.2) · ${F.T.toFixed(1)} °C (36–38)`);
    ev.push(`Flow ${F.q.toFixed(0)} of ${S.cmd.toFixed(0)} µL/min delivered · pressure ${F.P.toFixed(1)} kPa (warn 5.0)`);
    if(sim.ml&&A.feat){
      ml.push(`Isolation Forest score ${A.sc.toFixed(2)} against an alert threshold of ${sim.ml.thr.toFixed(2)}.`);
      const td=topDev(A.feat);
      if(td.length)ml.push('Furthest from the normal baseline: '+td.map(x=>`${FEATS[x.i].n} (${x.z>0?'+':'−'}${Math.abs(x.z).toFixed(1)}σ)`).join(', ')+'.');
      if(A.probs)ml.push(`Random Forest leans toward “${CLS_LABEL[A.top]}” at ${Math.round(A.topConf*100)}% confidence.`);
    }
    return {t:S.t-sim.t0,title,src,trigger,ev,ml,act:A.ctrlTxt};
  }
  function logEv(sev,ch,msg,src,trigger){
    sim.EV.unshift({t:S.t-sim.t0,sev,ch,msg,src,trig:trigger||''});if(sim.EV.length>80)sim.EV.pop();sim.evN++;
    if(sev==='warn'||sev==='crit'){sim.stats.alerts++;if(sim.stats.first==null)sim.stats.first=S.t-sim.t0;}
    if(sev!=='ok'&&src!=='sim')sim.why=buildWhy(msg,src,trigger||'');
  }
  sim.log=(sev,msg)=>logEv(sev,'sim',msg,'sim');

  /* --- rule layer (safety system, always active) --- */
  const lvT=v=>{const d=Math.abs(v-37);return d>2?2:d>1?1:0;};
  const lvPH=v=>v<7.2||v>7.6?2:(v<7.3||v>7.5?1:0);
  const lvDO=v=>v<4.5?2:(v<5.5||v>8.2?1:0);
  const lvQ=(q,c)=>c<12?0:(q/c<0.6?2:q/c<0.8?1:0);
  const lvP=v=>v>7?2:v>5?1:0;
  function setLevel(ch,lv,msgs,trig){
    const s=ST[ch];
    if(lv>s.level){s.dn=0;if(++s.up>=2){s.level=lv;s.up=0;logEv(lv===2?'crit':'warn',ch,msgs[lv],'rule',trig);}}
    else if(lv<s.level){s.up=0;if(++s.dn>=4){s.level=lv;s.dn=0;logEv(lv===0?'ok':'warn',ch,lv===0?msgs.ok:msgs[lv],'rule',trig);}}
    else{s.up=0;s.dn=0;}
  }
  function setFlag(k,cond,sev,ch,onMsg,offMsg,trig){
    const f=FL[k];
    if(cond){f.dn=0;if(!f.on&&++f.up>=2){f.on=true;logEv(sev,ch,onMsg,'rule',trig);}}
    else{f.up=0;if(f.on&&++f.dn>=4){f.on=false;if(offMsg)logEv('ok',ch,offMsg,'rule');}}
  }
  function features(){
    const F=A.F,rr=A.ratios,nr=rr.length,r3=rr.slice(-3).reduce((a,b)=>a+b,0)/Math.min(3,nr);
    const r8=rr.slice(-8),m8=r8.reduce((a,b)=>a+b,0)/r8.length,sd8=Math.sqrt(r8.reduce((a,b)=>a+(b-m8)*(b-m8),0)/r8.length);
    return [r3,sd8,F.T,regress(H.T,15)*15,F.pH,regress(H.pH,15)*15,F.DO,regress(H.DO,15)*15,F.P,M.cmd/Math.max(1,P.base)];
  }
  function analyze(m){
    const F=A.F;for(const k of CH)F[k]+=0.35*(m[k]-F[k]);
    const r=m.q/Math.max(1,m.cmd);A.ratios.push(r);if(A.ratios.length>12)A.ratios.shift();
    setLevel('T',lvT(F.T),{ok:'Temperature back in range',1:`Temperature ${F.T.toFixed(1)} °C is ${F.T>37?'above':'below'} the 36–38 °C range`,2:`Temperature critical at ${F.T.toFixed(1)} °C. Flow cannot correct this, check the heater`},'Temperature outside 36–38 °C (warn) or 35–39 °C (critical).');
    setLevel('pH',lvPH(F.pH),{ok:'pH back in range',1:`pH ${F.pH.toFixed(2)} is ${F.pH<7.4?'acidic':'alkaline'}, outside 7.30–7.50`,2:`pH critical at ${F.pH.toFixed(2)}`},'pH outside 7.30–7.50 (warn) or 7.20–7.60 (critical).');
    setLevel('DO',lvDO(F.DO),{ok:'Dissolved oxygen back in range',1:`Dissolved oxygen ${F.DO.toFixed(2)} mg/L is outside 5.5–8.2`,2:`Dissolved oxygen critical at ${F.DO.toFixed(2)} mg/L`},'Oxygen outside 5.5–8.2 mg/L (warn) or below 4.5 mg/L (critical).');
    setLevel('q',lvQ(F.q,m.cmd),{ok:'Delivered flow matches command',1:`Flow deficit: ${F.q.toFixed(0)} of ${m.cmd.toFixed(0)} µL/min delivered`,2:`Severe flow deficit: ${F.q.toFixed(0)} of ${m.cmd.toFixed(0)} µL/min delivered`},'Delivered flow below 80% (warn) or 60% (critical) of the command.');
    setLevel('P',lvP(F.P),{ok:'Pressure back below its warning level',1:`Channel pressure ${F.P.toFixed(1)} kPa is above 5.0`,2:`Channel pressure critical at ${F.P.toFixed(1)} kPa`},'Pressure above 5 kPa (warn) or 7 kPa (critical).');
    const n=A.ratios.length,last3=A.ratios.slice(-3),mean=A.ratios.reduce((a,b)=>a+b,0)/n;
    const sd=Math.sqrt(A.ratios.reduce((a,b)=>a+(b-mean)*(b-mean),0)/n);
    const bub=n>=8&&m.cmd>15&&Math.min(...last3)<0.5&&Math.max(...A.ratios)>0.8;
    const occ=n>=8&&!bub&&A.ratios.slice(-8).every(x=>x>0.1&&x<0.85)&&sd<0.1;
    setFlag('bubble',bub,'warn','flow','Air bubble suspected: flow dropped sharply and recovered','Bubble cleared','Flow fell below 50% of command within seconds and had been above 80% a moment earlier. Slow drifts do not match this pattern.');
    setFlag('occl',occ,'crit','flow','Channel narrowing suspected: delivered flow is steadily below command','Narrowing no longer detected','Delivered flow has stayed between 10% and 85% of command with little variation, and pressure per unit flow is higher than normal.');
    // trend forecast
    const defs={T:{up:38,dn:36,sig:0.2,arr:H.T},pH:{up:7.5,dn:7.3,sig:0.02,arr:H.pH},DO:{up:8.2,dn:5.5,sig:0.15,arr:H.DO}};
    for(const c of ['T','pH','DO']){
      const d=defs[c],slope=regress(d.arr,30),f=FC[c];f.slope=slope;f.eta=Infinity;
      if(A.predCd[c]>0)A.predCd[c]--;
      if(Math.abs(slope*30)>d.sig&&ST[c].level===0){
        const thr=slope>0?d.up:d.dn,eta=(thr-F[c])/slope;
        if(eta>0&&eta<=120){f.eta=eta;
          if(eta<60&&A.predCd[c]===0){A.predCd[c]=45;
            const nm={T:'Temperature',pH:'pH',DO:'Oxygen'}[c];
            logEv('info',c,`Forecast: ${nm} reaches ${c==='pH'?thr.toFixed(2):c==='T'?thr.toFixed(1)+' °C':thr.toFixed(1)+' mg/L'} in about ${Math.round(eta)} s`,'forecast',`A straight-line fit to the last 30 s predicts a breach of the ${c==='pH'?thr.toFixed(2):thr} limit.`);}
        }
      }
    }
    // machine-learning layer (complements the rules, never replaces them)
    if((sim.ml||sim.wantFeat)&&n>=8&&H.t.length>=20)A.feat=features();
    if(sim.ml&&A.feat){
      const sc=sim.ml.iso.score(A.feat);A.sc=A.sc?A.sc+0.4*(sc-A.sc):sc;
      const thr=sim.ml.thr;
      if(A.sc>thr){A.mlDn=0;
        if(++A.mlUp>=3&&!A.mlOn){A.mlOn=true;
          if(A.mlCd===0){A.mlCd=20;const td=topDev(A.feat);
            logEv('info','ml','Isolation Forest: unusual operating pattern'+(td.length?' ('+td.map(x=>FEATS[x.i].n.replace(/ \(.*\)/,'')).join(', ')+')':''),'ml','The combined readings sit far from the learned normal baseline, even if no single limit is crossed yet.');}}}
      else if(A.sc<thr*0.97){A.mlUp=0;if(++A.mlDn>=5&&A.mlOn){A.mlOn=false;logEv('ok','ml','Isolation Forest: pattern is back inside the normal baseline','ml');}}
      else A.mlUp=0;
      if(A.mlCd>0)A.mlCd--;
      const p=sim.ml.rf.predict(A.feat);
      A.probs=A.probs?A.probs.map((x,i)=>x+0.5*(p[i]-x)):p;
      let bi=0;for(let i=1;i<A.probs.length;i++)if(A.probs[i]>A.probs[bi])bi=i;
      A.top=CLASSES[bi].id;A.topConf=A.probs[bi];
      const anyRule=CH.some(c=>ST[c].level>0)||FL.bubble.on||FL.occl.on;
      const want=(A.top!=='normal'&&A.topConf>0.55&&(A.mlOn||anyRule||A.topConf>0.85))?A.top:'normal';
      if(want!==A.cls){
        if(++A.clsUp>=4){A.cls=want;A.clsUp=0;
          logEv(want==='normal'?'ok':'info','ml',want==='normal'?'Random Forest: back to normal operation':`Random Forest classifies this as ${CLS_LABEL[want].toLowerCase()} (${Math.round(A.topConf*100)}% confidence)`,'ml','The classifier was trained on simulated fault episodes. It only labels a fault when the anomaly detector or a rule agrees something is wrong.');}
      }else A.clsUp=0;
    }
  }

  /* --- feedback control of the virtual pump --- */
  function control(){
    const F=A.F,eph=(7.36-F.pH)/0.06,edo=(5.8-F.DO)/0.6,e=Math.max(eph,edo,0);
    const eh=Math.max((F.pH-7.48)/0.05,(F.DO-7.8)/0.6,0);
    A.I=e>0?clamp(A.I+5*e,0,100):A.I*0.96;
    const ff=(FC.pH.eta<40||FC.DO.eta<40)?12:0;
    let want=P.base+40*e+A.I+ff,reason='';
    if(e===0&&eh>0){want=P.base-50*Math.min(eh,1.5);A.I=0;reason='high';}
    A.cap=false;A.hold=false;
    if(F.P>4.9){want=Math.min(want,S.cmd*0.95);A.cap=true;}
    else if(F.P>4.5){want=Math.min(want,S.cmd);A.hold=true;}
    want=clamp(want,8,140);
    A.limited=!A.cap&&want>=139.5&&e>0.3;
    setFlag('limit',A.limited||(A.cap&&e>0.3),'warn','pump',A.cap?'Pressure limit is holding flow below what the tissue needs':'Pump at maximum flow and readings still out of range','Pump back within its limits','Raising flow is the only correction this controller has. It is blocked by the pressure ceiling (4.9 kPa) or the 140 µL/min pump limit. A different intervention is needed.');
    let cmd=S.cmd+clamp(want-S.cmd,-10,10);
    if(A.purgeCd>0)A.purgeCd--;
    if(FL.bubble.on&&A.purgeCd===0&&S.bub){S.purge=4;A.purgeCd=30;logEv('info','pump','Purge pulse started to clear the bubble','control','A short high-flow pulse (up to 130 µL/min) pushes the bubble out faster.');}
    if(S.purge>0)cmd=Math.max(cmd,130);
    const prev=S.cmd;S.cmd=cmd;
    let txt;
    if(S.purge>0)txt='Purging a bubble with a short high-flow pulse.';
    else if(A.cap)txt='Pressure limit is holding flow down. Tissue needs may not be met.';
    else if(A.limited)txt='Pump at its flow limit and cannot fully compensate.';
    else if(reason==='high'&&cmd<P.base-4)txt=`Lowering flow from ${P.base} to ${cmd.toFixed(0)} µL/min to bring a high reading back down.`;
    else if(FL.occl.on)txt=`Narrowing suspected. Compensating at ${cmd.toFixed(0)} µL/min.`;
    else if(cmd>P.base+4)txt=`Compensating for low pH or oxygen. Flow raised from ${P.base} to ${cmd.toFixed(0)} µL/min.`;
    else txt='Nominal. Flow is at baseline.';
    if(txt!==A.ctrlTxt&&Math.abs(cmd-prev)>=4&&Math.abs(cmd-P.base)>=8&&A.lastAct!==txt){A.lastAct=txt;
      logEv('info','pump',txt,'control',`pH error ${Math.max(eph,0).toFixed(2)}, oxygen error ${Math.max(edo,0).toFixed(2)}, pressure ${F.P.toFixed(1)} kPa. Command = baseline + proportional term + integral term (${A.I.toFixed(0)}).`);}
    A.ctrlTxt=txt;
  }

  /* --- once-per-second sampling --- */
  function sample(){
    M.q=Math.max(0,S.q+gauss()*0.8);M.T=S.T+gauss()*0.05;M.pH=S.pH+gauss()*0.007;M.DO=S.DO+gauss()*0.04;M.P=Math.max(0,S.P+gauss()*0.04);M.cmd=S.cmd;
    H.t.push(S.t);for(const k of ['q','T','pH','DO','P','cmd'])H[k].push(M[k]);
    bio();
    analyze(M);
    H.sc.push(A.sc);
    if(H.t.length>700)for(const k in H)H[k].shift();
    if(sim.ai)control();else{S.cmd=P.base;A.cap=A.hold=A.limited=false;A.ctrlTxt='Manual mode. Pump holds the baseline flow while the AI keeps monitoring.';}
    const st=sim.stats;st.n++;
    const ok=CH.every(c=>ST[c].level===0);if(ok)st.ok++;
    st.okHist.push(ok);if(st.okHist.length>400)st.okHist.shift();
    st.peak=Math.max(st.peak,S.cmd);if(sim.ai)st.aiN++;
    st.minViab=Math.min(st.minViab,S.viab);
    if(Math.abs(S.pH-7.4)>Math.abs(st.worstPH-7.4))st.worstPH=S.pH;
  }
  function tick(dt){step(dt);S.t+=dt;if(S.t>=sim.nextS-1e-9){sample();sim.nextS+=1;}}
  sim.advance=dt=>{sim.acc+=dt;let g=0;while(sim.acc>=DT&&g++<800){tick(DT);sim.acc-=DT;}};
  sim.run=sec=>{const n=Math.round(sec/DT);for(let i=0;i<n;i++)tick(DT);};
  sim.warm=sec=>{sim.run(sec);sim.t0=S.t;sim.nextS=Math.floor(S.t)+1;sim.EV=[];sim.evN++;sim.why=null;resetStats();
    A.mlOn=false;A.mlUp=A.mlDn=0;A.mlCd=0;A.cls='normal';A.clsUp=0;A.predCd={T:0,pH:0,DO:0};};
  sim.recovered=()=>{const h=sim.stats.okHist;return h.length>=30&&h.slice(-30).every(Boolean);};
  return sim;
}
export function getRandom(){return rnd;}
export function setRandom(f){rnd=f;}

