// User interface: DOM, controls, live refresh loop and start-up.

import './style.css';
import { BENCH, runBench } from './bench.js';
import { C, drawBench, drawChart, readColors } from './charts.js';
import { runs, saveRun } from './history.js';
import { trainModels } from './ml.js';
import { exportReport } from './report.js';
import { CH, CHN, CLASSES, CLS_LABEL, FEATS, NOMINAL, SCEN, createSim } from './sim.js';
import { $, clamp, esc, fmtT, pct } from './util.js';
import { makeViewer } from './viewer.js';

/* ================= app state and colours ================= */
let ML=null,sim=null,viewer=null,scenKey='normal',runName='Normal',customized=false,speed=3,paused=false,baseFlow=50;
/* ================= build static DOM ================= */
const TILES=[{id:'q',name:'Flow rate',unit:'µL/min',color:'flow',dec:1},{id:'T',name:'Temperature',unit:'°C',color:'temp',dec:2},
  {id:'pH',name:'pH',unit:'',color:'ph',dec:2},{id:'DO',name:'Dissolved oxygen',unit:'mg/L',color:'do',dec:2}];
$('tiles').innerHTML=TILES.map(t=>`<section class="card tile" style="--c:var(--c-${t.color})" aria-label="${t.name}">
  <div class="th"><span class="lbl"><i class="dot"></i>${t.name}</span><span class="pill" id="pl-${t.id}">OK</span></div>
  <div class="val"><span id="v-${t.id}">–</span><small>${t.unit}</small></div>
  <canvas id="cv-${t.id}" role="img" aria-label="${t.name} over the last 150 seconds with a 30 second forecast"></canvas>
  <div class="sub"><span id="s1-${t.id}"></span><span id="s2-${t.id}"></span></div></section>`).join('');
$('scen').innerHTML=Object.keys(SCEN).map(k=>`<button type="button" data-s="${k}" aria-pressed="false">${SCEN[k].label}</button>`).join('');
const BIO=[['stress','Cell stress index'],['oxy','Oxygen availability'],['meta','Metabolic activity'],['tissue','Simulated tissue condition'],['stab','Environmental stability']];
$('bio').innerHTML=BIO.map(b=>`<div class="bio"><span>${b[1]}</span><div class="bar"><i id="bb-${b[0]}" style="width:0"></i></div><b id="bv-${b[0]}">–</b></div>`).join('');
const CTRL=[
  ['Low pH (acid build-up)','Yes','Raise flow. Limited by the 4.9 kPa pressure ceiling.',F=>F.pH<7.3],
  ['Low dissolved O₂','Partly','Flow helps only while the supplied medium holds enough oxygen. A weak supply needs re-oxygenation.',F=>F.DO<5.5],
  ['High dissolved O₂','Yes','Lower flow. The controller cuts flow when oxygen passes 7.8 mg/L.',F=>F.DO>8.2],
  ['High pH','Partly','Lower flow. A persistent high pH points at the medium buffer, which this model does not include.',F=>F.pH>7.5],
  ['Temperature drift','No','Heater or thermal control. Flow has almost no effect, so the AI raises an alert.',F=>sim.ST.T.level>0],
  ['Channel narrowing','No','The pump can only compensate up to the pressure limit. Flush or replace the chip.',F=>sim.FL.occl.on],
  ['Air bubbles','Partly','A short purge pulse helps. The source of the air needs fixing.',F=>sim.FL.bubble.on]
];
let ctrlKey='';
/* ================= controls ================= */
const SL=[['sBase','base',v=>v.toFixed(0)+' µL/min'],['sLoad','load',v=>v.toFixed(1)+'×'],['sAcid','acid',v=>v.toFixed(1)+'×'],['sO2','o2',v=>v.toFixed(1)+' mg/L'],['sOccl','occl',v=>v.toFixed(0)+' %'],['sHeat','heat',v=>(v>=0?'+':'')+v.toFixed(1)+' °C']];
function syncSliders(){for(const [id,key,f] of SL){$(id).value=sim.P[key];$('o'+id.slice(1)).textContent=f(sim.P[key]);}$('cBubble').checked=sim.P.bubble;}
function markButtons(){document.querySelectorAll('#scen button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.s===scenKey)));}
function markCustom(){if(!customized){customized=true;runName+=' (edited)';}scenKey='custom';markButtons();$('scenNote').textContent='Custom operating conditions.';}
for(const [id,key,f] of SL)$(id).addEventListener('input',e=>{const v=parseFloat(e.target.value);sim.P[key]=v;$('o'+id.slice(1)).textContent=f(v);if(key==='base')baseFlow=v;else markCustom();});
$('cBubble').addEventListener('change',e=>{sim.P.bubble=e.target.checked;markCustom();});
function startSim(key){
  const s=createSim({p:{base:baseFlow},ai:$('aiOn').checked,ml:ML});
  s.warm(60);Object.assign(s.P,SCEN[key].p);
  sim=s;scenKey=key;runName=SCEN[key].label;customized=false;
  sim.log('info','Scenario started from healthy tissue: '+SCEN[key].label);
  syncSliders();markButtons();$('scenNote').textContent=SCEN[key].note;lastEvN=-1;
}
function setScenario(key){
  if($('contSim').checked){
    Object.assign(sim.P,NOMINAL,{base:baseFlow},SCEN[key].p);
    runName+=' → '+SCEN[key].label;scenKey=key;customized=false;sim.log('info','Scenario continued without a reset: '+SCEN[key].label);
    syncSliders();markButtons();$('scenNote').textContent=SCEN[key].note+' (continuing the current simulation state)';
  }else{saveRun(sim,runName);startSim(key);}
}
$('scen').addEventListener('click',e=>{const b=e.target.closest('button');if(b)setScenario(b.dataset.s);});
function setSpeedBtns(){document.querySelectorAll('[data-speed]').forEach(x=>x.setAttribute('aria-pressed',String(+x.dataset.speed===speed)));}
$('runBtn').addEventListener('click',()=>{paused=!paused;$('runBtn').textContent=paused?'Resume':'Pause';});
document.querySelectorAll('[data-speed]').forEach(b=>b.addEventListener('click',()=>{speed=+b.dataset.speed;setSpeedBtns();}));
$('resetBtn').addEventListener('click',()=>{
  saveRun(sim,runName);baseFlow=NOMINAL.base;$('aiOn').checked=true;$('contSim').checked=false;speed=3;paused=false;$('runBtn').textContent='Pause';setSpeedBtns();startSim('normal');
});
$('aiOn').addEventListener('change',e=>{sim.ai=e.target.checked;sim.log('info',e.target.checked?'AI feedback control enabled':'Manual pump mode. Monitoring continues.');});
$('viewReset').addEventListener('click',()=>{if(viewer)viewer.resetView();});
$('benchBtn').addEventListener('click',()=>{
  if(BENCH.running)return;$('benchBtn').disabled=true;$('benchStatus').textContent='running 0/'+Object.keys(SCEN).length;
  runBench((i,n)=>{$('benchStatus').textContent=`running ${i}/${n}`;},()=>{$('benchBtn').disabled=false;$('benchStatus').textContent='done';renderBench();});
});
function renderBench(){
  if(!BENCH.rows)return;
  $('benchBody').innerHTML=BENCH.rows.map(r=>{const gain=r.on.inr-r.off.inr;
    return `<tr><td>${r.label}</td><td class="num">${pct(r.off.inr)}</td><td class="num"><b>${pct(r.on.inr)}</b>${gain>0.05?' ▲':gain<-0.05?' ▼':''}</td><td class="num">${r.off.pH.toFixed(2)} / ${r.on.pH.toFixed(2)}</td><td class="num">${pct(r.off.viab)} / ${pct(r.on.viab)}</td><td>off ${r.off.rec}/${r.off.reps} · on ${r.on.rec}/${r.on.reps}</td></tr>`;}).join('');
}

/* ================= live refresh ================= */
let lastEvN=-1,lastHistKey='';
const LBL=['OK','WARN','CRIT'],CLS=['','warn','crit'];
function barCol(v,warn,crit){return v>=crit?'var(--crit)':v>=warn?'var(--warn)':'var(--ok)';}
function refresh(){
  const S=sim.S,M=sim.M,A=sim.A,ST=sim.ST,FL=sim.FL,FC=sim.FC,F=A.F;
  $('clock').textContent='T+'+fmtT(S.t-sim.t0);
  const tgt={q:`Command ${M.cmd.toFixed(0)}`,T:'Target 37.0',pH:'Target 7.40',DO:'Target 6.5'};
  const etaT=c=>ST[c].level>0?'Out of range':Number.isFinite(FC[c].eta)?`Breach in ~${Math.round(FC[c].eta)} s`:'Stable';
  const sub2={q:`Pressure ${M.P.toFixed(1)} kPa`,T:etaT('T'),pH:etaT('pH'),DO:etaT('DO')};
  for(const t of TILES){
    $('v-'+t.id).textContent=M[t.id].toFixed(t.dec);
    const p=$('pl-'+t.id),lv=ST[t.id].level;p.textContent=LBL[lv];p.className='pill '+CLS[lv];
    $('s1-'+t.id).textContent=tgt[t.id];$('s2-'+t.id).textContent=sub2[t.id];
  }
  // hydraulics
  $('kCmd').textContent=S.cmd.toFixed(0);$('kP').textContent=M.P.toFixed(1);$('kSplit').textContent=pct(S.f1);
  $('kV1').textContent=S.v1.toFixed(2);$('kV2').textContent=S.v2.toFixed(2);$('kV3').textContent=S.v3.toFixed(2);$('kShear').textContent=S.shear.toFixed(3);
  const pb=$('pBar');pb.style.width=clamp(M.P/8*100,0,100)+'%';pb.style.background=M.P>7?'var(--crit)':M.P>5?'var(--warn)':'var(--ok)';
  // biology (simulated)
  const set=(k,w,txt,col)=>{$('bb-'+k).style.width=clamp(w,0,100)+'%';$('bb-'+k).style.background=col;$('bv-'+k).textContent=txt;};
  set('stress',S.stress*100,Math.round(S.stress*100)+' / 100',barCol(S.stress,0.35,0.65));
  set('oxy',S.oxy*100,Math.round(S.oxy*100)+'%',S.oxy<0.7?'var(--crit)':S.oxy<0.85?'var(--warn)':'var(--ok)');
  set('meta',S.metaAct/2*100,Math.round(S.metaAct*100)+'%',S.metaAct>2||S.metaAct<0.5?'var(--warn)':'var(--ok)');
  set('tissue',S.viab*100,sim.tissue()+' '+Math.round(S.viab*100)+'%',S.viab<0.7?'var(--crit)':S.viab<0.9?'var(--warn)':'var(--ok)');
  set('stab',S.stab*100,Math.round(S.stab*100)+'%',S.stab<0.5?'var(--crit)':S.stab<0.75?'var(--warn)':'var(--ok)');
  // AI status line
  $('aiTxt').textContent=A.ctrlTxt;
  $('aiDot').style.background=(A.cap||A.limited)?'var(--warn)':sim.ai?'var(--accent)':'var(--muted)';
  // Isolation Forest panel
  if(ML){
    $('mlTag').textContent='100 trees · '+FEATS.length+' inputs';
    $('scoreVal').textContent=A.sc?A.sc.toFixed(2):'–';
    const sp=$('scorePill');sp.textContent=A.mlOn?'ANOMALY':'NORMAL';sp.className='pill '+(A.mlOn?'warn':'');
    $('scoreThr').textContent='Alert threshold '+ML.thr.toFixed(2)+', three samples in a row';
    const e=ML.eval;
    $('mlInfo').textContent=`Trained on ${e.nNormal} samples from simulated healthy runs at different flow rates and cell loads (${(e.ms/1000).toFixed(1)} s in your browser). On held-out simulated episodes it flagged ${pct(e.faultRate)} of fault samples and ${pct(e.fpRate)} of normal samples. Faults that the pump partly corrects look normal to it, which is why the rule layer stays on.`;
    // classifier
    $('clsTop').textContent=CLS_LABEL[A.top];$('clsConf').textContent=Math.round(A.topConf*100)+'% confidence';
    $('cls').innerHTML=CLASSES.map((c,i)=>{const p=A.probs?A.probs[i]:0,top=c.id===A.top&&A.probs;
      return `<div class="vote${top?' top':''}"><span>${c.label}</span><div class="bar"><i style="width:${Math.round(p*100)}%"></i></div><span>${Math.round(p*100)}</span></div>`;}).join('');
    const anyRule=CH.some(c=>ST[c].level>0)||FL.bubble.on||FL.occl.on;
    $('clsAgree').textContent=(anyRule&&A.cls!=='normal'?'The rule layer and the classifier both report a problem. ':anyRule?'The rules report a problem. The classifier has not committed to a fault type yet. ':A.cls!=='normal'?'The classifier reports a fault before any rule limit is crossed. ':'No fault reported by rules or models. ')+`Held-out accuracy on simulated episodes: ${pct(e.rfAcc)}. Real hardware would need real training data.`;
    // baseline comparison
    if(A.feat){$('cmpBody').innerHTML=FEATS.map((f,j)=>{const v=A.feat[j],z=(v-ML.mean[j])/ML.sd[j],az=Math.abs(z),cls=az>4?'crit':az>2.5?'warn':'';
      return `<tr${az>4?' class="hl"':''}><td>${f.n}</td><td>${ML.lo[j].toFixed(f.d)} to ${ML.hi[j].toFixed(f.d)}</td><td class="num">${v.toFixed(f.d)}</td><td><span class="zbar ${cls}" style="width:${Math.round(Math.min(az/6,1)*70)}px"></span> ${z>=0?'+':'−'}${az.toFixed(1)}σ</td></tr>`;}).join('');}
  }else{$('mlTag').textContent='training…';$('scoreVal').textContent='–';$('scorePill').textContent='LEARNING';$('scorePill').className='pill info';
    $('cmpBody').innerHTML='<tr><td colspan="4" class="empty">Training the models on simulated healthy and faulty runs…</td></tr>';$('clsTop').textContent='–';}
  // why panel
  const w=sim.why;
  if(w)$('why').innerHTML=`<p><b>${esc(w.title)}</b> <span class="pill info">${w.src==='ml'?'machine learning':w.src==='rule'?'safety rule':w.src==='forecast'?'forecast':'controller'}</span> <span class="tag">T+${fmtT(w.t)}</span></p>
    ${w.trigger?`<p>${esc(w.trigger)}</p>`:''}<div class="h">Evidence</div>${w.ev.map(x=>`<p>${esc(x)}</p>`).join('')}
    ${w.ml.length?`<div class="h">Model view</div>${w.ml.map(x=>`<p>${esc(x)}</p>`).join('')}`:''}<div class="h">Pump at that moment</div><p>${esc(w.act)}</p>`;
  else $('why').innerHTML='<p class="empty">No decision yet. Choose a scenario to watch the AI explain itself.</p>';
  // controllability
  const act=CTRL.map(r=>r[3](F)),key=act.join('');
  if(key!==ctrlKey){ctrlKey=key;$('ctrlBody').innerHTML=CTRL.map((r,i)=>`<tr${act[i]?' class="hl"':''}><td>${r[0]}${act[i]?' <span class="pill warn">active</span>':''}</td><td><b>${r[1]}</b></td><td>${r[2]}</td></tr>`).join('');}
  // alerts
  const chips=[];
  for(const c of CH)if(ST[c].level>0)chips.push(`<span class="pill ${CLS[ST[c].level]}">${CHN[c]} ${LBL[ST[c].level].toLowerCase()}</span>`);
  if(FL.bubble.on)chips.push('<span class="pill warn">Bubble</span>');if(FL.occl.on)chips.push('<span class="pill crit">Narrowing</span>');if(FL.limit.on)chips.push('<span class="pill warn">Pump limit</span>');
  if(A.mlOn)chips.push('<span class="pill info">ML anomaly</span>');if(A.cls!=='normal')chips.push(`<span class="pill info">${CLS_LABEL[A.cls]}</span>`);
  for(const c of ['T','pH','DO'])if(ST[c].level===0&&Number.isFinite(FC[c].eta)&&FC[c].eta<60)chips.push(`<span class="pill info">Forecast ${CHN[c]}</span>`);
  $('active').innerHTML=chips.length?chips.join(''):'<span class="pill">All channels in range</span>';
  if(sim.evN!==lastEvN){lastEvN=sim.evN;
    $('feed').innerHTML=sim.EV.length?sim.EV.slice(0,40).map(e=>`<li><time>${fmtT(e.t)}</time><span class="sev ${e.sev}">${{info:e.src==='ml'?'ml':'info',warn:'warn',crit:'crit',ok:'clear'}[e.sev]}</span><span>${esc(e.msg)}${e.trig?`<small>${esc(e.trig)}</small>`:''}</span></li>`).join(''):'<li class="empty" style="display:block">No events yet. Pick a scenario to see the AI respond.</li>';}
  // history
  const st=sim.stats,hk=st.n+'|'+runs.length;
  if(hk!==lastHistKey){lastHistKey=hk;
    const row=(r,live)=>`<tr${live?' class="live"':''}><td>${esc(r.name)}${live?' · running':''}</td><td class="num">${fmtT(r.dur)}</td><td class="num">${r.dur?pct(r.tir):'–'}</td><td class="num">${r.alerts}</td><td class="num">${r.first==null?'–':fmtT(r.first)}</td><td class="num">${pct(r.viab)}</td><td class="num">${pct(r.ai)}</td></tr>`;
    $('hist').innerHTML=row({name:runName,dur:st.n,tir:st.n?st.ok/st.n:0,alerts:st.alerts,first:st.first,viab:st.minViab,ai:st.n?st.aiN/st.n:0},true)+runs.map(r=>row(r,false)).join('');}
}
function drawAll(){
  const H=sim.H,FC=sim.FC;
  drawChart($('cv-q'),{series:[{data:H.cmd,color:C.muted,dash:[4,3],w:1.3},{data:H.q,color:C.flow,main:true}],lo:0,hi:160,dec:0});
  drawChart($('cv-T'),{series:[{data:H.T,color:C.temp,main:true}],lo:33,hi:41,dec:1,band:[36,38],fc:{slope:FC.T.slope,sig:0.2}});
  drawChart($('cv-pH'),{series:[{data:H.pH,color:C.ph,main:true}],lo:7.0,hi:7.7,dec:2,band:[7.3,7.5],fc:{slope:FC.pH.slope,sig:0.02}});
  drawChart($('cv-DO'),{series:[{data:H.DO,color:C.do,main:true}],lo:3,hi:9,dec:1,band:[5.5,8.2],fc:{slope:FC.DO.slope,sig:0.15}});
  drawChart($('cv-score'),{series:[{data:H.sc,color:C.ph,main:true}],lo:0.3,hi:0.8,dec:2,hl:ML?ML.thr:null});
  drawBench();
}

$('reportBtn').addEventListener('click',()=>exportReport({sim,ML,runName}));

/* ================= start ================= */
readColors();
try{viewer=makeViewer();}catch(e){viewer=null;console.error(e);}
startSim('normal');sim.EV=[];sim.evN++;sim.log('info','Simulation started with healthy tissue');
setSpeedBtns();refresh();
matchMedia('(prefers-color-scheme: dark)').addEventListener&&matchMedia('(prefers-color-scheme: dark)').addEventListener('change',readColors);
new MutationObserver(readColors).observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});
let lastT=performance.now(),frame=0,lastUI=0;
function loop(now){
  const dtReal=Math.min(0.1,(now-lastT)/1000);lastT=now;frame++;
  if(frame%45===0)readColors();
  if(!paused)sim.advance(dtReal*speed);
  if(viewer){try{viewer.render(sim,dtReal,speed,paused,{auto:$('autoRot').checked,ports:$('showPorts').checked,});}
    catch(err){console.error(err);viewer=null;$('v3d').innerHTML='<div class="nowebgl">The 3D view hit an error and was turned off. Every other panel still works.</div>';}}
  drawAll();
  if(now-lastUI>100){lastUI=now;refresh();}
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
setTimeout(()=>{
  try{ML=trainModels();sim.ml=ML;sim.log('info','Isolation Forest and Random Forest trained on simulated runs');}
  catch(e){console.error(e);$('mlTag').textContent='training failed';}
},150);


