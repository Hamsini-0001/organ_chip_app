// Printable report export (opens in a new tab).

import { BENCH } from './bench.js';
import { C, drawBench, drawChart, withColors } from './charts.js';
import { runs } from './history.js';
import { CHN, CLS_LABEL } from './sim.js';
import { $, esc, fmtT, pct } from './util.js';

const LIGHT={ink:'#0e1d22',muted:'#53686f',line:'#cddadd',accent:'#0a7c78',surface2:'#e2eaec',flow:'#1d66c9',temp:'#c9461c',ph:'#7a45c9',do:'#08867a',ok:'#12803f',warn:'#a86d00',crit:'#cc3030'};
function chartImage(w,h,paint){
  const cv=document.createElement('canvas');
  cv.style.cssText='position:fixed;left:-9999px;top:0;width:'+w+'px;height:'+h+'px';
  document.body.appendChild(cv);
  let url='';
  try{
    withColors(LIGHT,()=>paint(cv));
    const out=document.createElement('canvas');out.width=cv.width;out.height=cv.height;
    const x=out.getContext('2d');x.fillStyle='#ffffff';x.fillRect(0,0,out.width,out.height);x.drawImage(cv,0,0);
    url=out.toDataURL('image/png');
  }finally{cv.remove();}
  return url;
}
function buildReport(ctx){
  const {sim,ML,runName}=ctx;
  const S=sim.S,M=sim.M,H=sim.H,st=sim.stats,P=sim.P,A=sim.A,N=Math.max(60,H.t.length);
  const L=LIGHT;
  const specs=[
    ['Pump command (dashed) and delivered flow, µL/min',{series:[{data:H.cmd,color:L.muted,dash:[4,3],w:1.3},{data:H.q,color:L.flow,main:true}],lo:0,hi:160,dec:0,N}],
    ['Temperature, °C (green band is the target range)',{series:[{data:H.T,color:L.temp,main:true}],lo:33,hi:41,dec:1,band:[36,38],N}],
    ['pH (green band is the target range)',{series:[{data:H.pH,color:L.ph,main:true}],lo:7.0,hi:7.7,dec:2,band:[7.3,7.5],N}],
    ['Dissolved oxygen, mg/L (green band is the target range)',{series:[{data:H.DO,color:L.do,main:true}],lo:3,hi:9,dec:1,band:[5.5,8.2],N}],
    ['Channel pressure, kPa (dashed line is the 5.0 kPa warning limit)',{series:[{data:H.P,color:L.accent,main:true}],lo:0,hi:8,dec:1,hl:5,N}]
  ];
  if(ML)specs.push(['Isolation Forest anomaly score (dashed line is the alert threshold)',{series:[{data:H.sc,color:L.ph,main:true}],lo:0.3,hi:0.8,dec:2,hl:ML.thr,N}]);
  const imgs=specs.map(s=>[s[0],chartImage(640,150,cv=>drawChart(cv,s[1]))]);
  const benchImg=BENCH.rows?chartImage(640,200,cv=>drawBench(cv)):'';
  const row=a=>'<tr>'+a.map((c,i)=>'<td'+(i&&/^[\d.+\-−–%\s/▲▼]+$/.test(String(c).replace(/<[^>]*>/g,''))?' class="n"':'')+'>'+c+'</td>').join('')+'</tr>';
  const kv=a=>'<tr><td>'+a[0]+'</td><td>'+a[1]+'</td></tr>';
  const cap=x=>x?x.charAt(0).toUpperCase()+x.slice(1):'';
  const th=a=>'<thead><tr>'+a.map(c=>'<th>'+c+'</th>').join('')+'</tr></thead>';
  const lvl=['OK','Warning','Critical'];
  const sev={info:'Info',warn:'Warning',crit:'Critical',ok:'Cleared'};
  const src={rule:'Safety rule',ml:'Machine learning',forecast:'Forecast',sim:'Simulation',ctrl:'Controller'};
  const summary=[
    ['Run',esc(runName)],
    ['Simulated duration',fmtT(st.n)],
    ['Time with all channels in range',st.n?pct(st.ok/st.n):'–'],
    ['Alerts raised',String(st.alerts)],
    ['First alert after',st.first==null?'none':fmtT(st.first)],
    ['Lowest simulated viability',pct(st.minViab)],
    ['Worst pH',st.worstPH.toFixed(2)],
    ['Peak pump command',st.peak.toFixed(0)+' µL/min'],
    ['AI pump control active',st.n?pct(st.aiN/st.n):'–'],
    ['Simulated tissue condition',sim.tissue()+' ('+pct(S.viab)+')']
  ];
  const now=[
    ['Flow rate',M.q.toFixed(1)+' µL/min',lvl[sim.ST.q.level]],
    ['Temperature',M.T.toFixed(2)+' °C',lvl[sim.ST.T.level]],
    ['pH',M.pH.toFixed(2),lvl[sim.ST.pH.level]],
    ['Dissolved oxygen',M.DO.toFixed(2)+' mg/L',lvl[sim.ST.DO.level]],
    ['Channel pressure',M.P.toFixed(1)+' kPa',lvl[sim.ST.P.level]]
  ];
  const cond=[
    ['Baseline pump flow',P.base.toFixed(0)+' µL/min'],['Cell metabolic load',P.load.toFixed(1)+'×'],
    ['Acid production',P.acid.toFixed(1)+'×'],['O₂ in supplied medium',P.o2.toFixed(1)+' mg/L'],
    ['Top-channel narrowing',P.occl.toFixed(0)+' %'],['Heater plate offset',(P.heat>=0?'+':'')+P.heat.toFixed(1)+' °C'],
    ['Air bubbles at the inlet',P.bubble?'on':'off'],['AI feedback control',sim.ai?'on':'off']
  ];
  const evs=sim.EV.slice().reverse();
  const w=sim.why;
  const mlTxt=ML?`<p>Isolation Forest: 100 trees, trained on ${ML.eval.nNormal} samples from simulated healthy runs. On held-out simulated episodes it flagged ${pct(ML.eval.faultRate)} of fault samples and ${pct(ML.eval.fpRate)} of normal samples. Alert threshold ${ML.thr.toFixed(2)}.</p>
    <p>Random Forest: 60 trees, depth 9, 8 operating classes, ${pct(ML.eval.rfAcc)} accuracy on held-out simulated episodes. Current classifier output: <b>${esc(CLS_LABEL[A.top])}</b> (${Math.round(A.topConf*100)}% confidence).</p>`
    :'<p>The models had not finished training when this report was made.</p>';
  const css=`@page{size:A4;margin:14mm}*{box-sizing:border-box}body{font:13px/1.45 "Segoe UI",Inter,system-ui,sans-serif;color:#0e1d22;margin:0;background:#fff}
  .page{max-width:820px;margin:0 auto;padding:24px}h1{font-size:24px;margin:0 0 2px}h2{font-size:15px;margin:22px 0 8px;padding-bottom:4px;border-bottom:1px solid #cddadd;break-after:avoid}
  p{margin:6px 0}.meta{color:#53686f;font-size:12px}.bar{display:flex;gap:8px;margin:14px 0}.bar button{font:inherit;padding:7px 14px;border:1px solid #0a7c78;background:#0a7c78;color:#fff;border-radius:6px;cursor:pointer}
  table{border-collapse:collapse;width:100%;margin:6px 0;font-size:12px}th,td{border-bottom:1px solid #dfe8ea;padding:4px 8px;text-align:left;vertical-align:top}th{background:#eef3f4;font-weight:600}td.n{text-align:right;font-variant-numeric:tabular-nums}
  figure{margin:10px 0;break-inside:avoid}figcaption{font-size:12px;color:#53686f;margin-bottom:2px}img{width:100%;height:auto;display:block;border:1px solid #dfe8ea}
  .cols{display:grid;grid-template-columns:1fr 1fr;gap:18px}.note{font-size:11.5px;color:#53686f}tr{break-inside:avoid}
  @media print{.bar{display:none}.page{padding:0;max-width:none}}`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Virtual Organ-on-Chip report</title><style>${css}</style></head><body><div class="page">
  <h1>Virtual Organ-on-Chip: simulation report</h1>
  <p class="meta">Created ${esc(new Date().toLocaleString())} · simulated time T+${fmtT(S.t-sim.t0)} · every value in this report is simulated</p>
  <div class="bar"><button type="button" onclick="window.print()">Print or save as PDF</button></div>

  <h2>1. Run summary</h2>
  <table>${summary.map(kv).join('')}</table>
  <p class="note">${esc(document.getElementById('scenNote').textContent||'')}</p>

  <div class="cols"><div><h2>2. Operating conditions</h2><table>${cond.map(kv).join('')}</table></div>
  <div><h2>3. Readings at report time</h2><table>${th(['Channel','Value','Status'])}${now.map(r=>row(r)).join('')}</table></div></div>

  <h2>4. Charts over the recorded run</h2>
  ${imgs.map(i=>`<figure><figcaption>${esc(i[0])}</figcaption><img alt="${esc(i[0])}" src="${i[1]}"></figure>`).join('')}
  <p class="note">Charts show up to the last ${N} simulated seconds (about ${fmtT(N)}) of this run.</p>

  <h2>5. AI monitoring</h2>${mlTxt}
  ${w?`<p><b>Latest AI decision:</b> ${esc(w.title)} (${esc(src[w.src]||w.src)}, T+${fmtT(w.t)}).</p>${w.trigger?`<p>${esc(w.trigger)}</p>`:''}${w.ev.map(x=>`<p>${esc(x)}</p>`).join('')}<p>Pump at that moment: ${esc(w.act)}</p>`:'<p>No AI decision has been recorded in this run yet.</p>'}

  <h2>6. Alert log</h2>
  ${evs.length?`<table>${th(['Time','Level','Channel','Source','Message'])}${evs.map(e=>row([fmtT(e.t),sev[e.sev]||e.sev,esc(CHN[e.ch]||cap(e.ch)),esc(src[e.src]||e.src),esc(e.msg)+(e.trig?'<br><span class="note">'+esc(e.trig)+'</span>':'')])).join('')}</table>`:'<p>No alerts were logged.</p>'}

  <h2>7. Scenario comparison: AI control off vs on</h2>
  ${BENCH.rows?`<figure><img alt="Time in range per scenario with AI off and on" src="${benchImg}"></figure>
  <table>${th(['Scenario','In range, AI off','In range, AI on','Worst pH off / on','Min viability off / on','Recovers (of '+BENCH.rows[0].off.reps+')'])}${BENCH.rows.map(r=>row([esc(r.label),pct(r.off.inr),pct(r.on.inr),r.off.pH.toFixed(2)+' / '+r.on.pH.toFixed(2),pct(r.off.viab)+' / '+pct(r.on.viab),r.off.rec+' off, '+r.on.rec+' on'])).join('')}</table>
  <p class="note">Headless runs, 3 repeats each, 180 s of fault after a 60 s healthy start.</p>`:'<p>The scenario comparison had not been run when this report was made. Press "Run comparison" in section 5 of the page and export again to include it.</p>'}

  <h2>8. Simulation history</h2>
  <table>${th(['Run','Length','In range','Alerts','Detect','Min viability','AI on'])}${[{name:runName+' (this run)',dur:st.n,tir:st.n?st.ok/st.n:0,alerts:st.alerts,first:st.first,viab:st.minViab,ai:st.n?st.aiN/st.n:0}].concat(runs).map(r=>row([esc(r.name),fmtT(r.dur),r.dur?pct(r.tir):'–',String(r.alerts),r.first==null?'–':fmtT(r.first),pct(r.viab),pct(r.ai)])).join('')}</table>

  <h2>Model notes</h2>
  <p class="note">All sensor readings, tissue indicators and results come from the page's own simplified model. The hydraulics are illustrative, not CFD, and nothing has been validated against a physical chip or measured from real cells. Accuracy of the machine-learning models on simulated data does not predict accuracy on real hardware. The rule-based safety layer stays active beside both models.</p>
  </div></body></html>`;
}
export function exportReport(ctx){
  let html;
  try{html=buildReport(ctx);}catch(err){console.error(err);alert('The report could not be built: '+err.message);return;}
  const win=window.open('','_blank');
  if(win){win.document.open();win.document.write(html);win.document.close();}
  else{
    const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([html],{type:'text/html'}));
    a.download='organ-on-chip-report.html';document.body.appendChild(a);a.click();a.remove();
  }
}
