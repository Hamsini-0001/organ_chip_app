// Canvas charts and the benchmark bar chart.

import { BENCH } from './bench.js';
import { $, clamp } from './util.js';

export let C={};
export function readColors(){
  const cs=getComputedStyle(document.documentElement),g=n=>cs.getPropertyValue(n).trim();
  C={ink:g('--ink'),muted:g('--muted'),line:g('--line'),accent:g('--accent'),surface2:g('--surface2'),
     flow:g('--c-flow'),temp:g('--c-temp'),ph:g('--c-ph'),do:g('--c-do'),ok:g('--ok'),warn:g('--warn'),crit:g('--crit')};
}
export function fit(cv){
  const r=cv.getBoundingClientRect(),dpr=Math.min(2,window.devicePixelRatio||1);
  const w=Math.max(10,Math.round(r.width)),h=Math.max(10,Math.round(r.height));
  if(cv.width!==Math.round(w*dpr)||cv.height!==Math.round(h*dpr)){cv.width=Math.round(w*dpr);cv.height=Math.round(h*dpr);}
  const ctx=cv.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);return {ctx,w,h};
}
export function drawChart(cv,o){
  const {ctx,w,h}=fit(cv);ctx.clearRect(0,0,w,h);
  const padL=36,padR=8,padT=6,padB=16,pw=w-padL-padR,ph=h-padT-padB,N=o.N||150,F=o.fc?30:0;
  let lo=o.lo,hi=o.hi;
  for(const s of o.series){const d=s.data;for(let i=Math.max(0,d.length-N);i<d.length;i++){const v=d[i];if(v<lo)lo=v-(hi-lo)*0.05;if(v>hi)hi=v+(hi-lo)*0.05;}}
  const y=v=>padT+ph*(1-(v-lo)/(hi-lo)),x=j=>padL+pw*((N-1+j)/(N-1+F));
  ctx.font='400 10px JetBrains Mono, monospace';ctx.textBaseline='middle';
  for(let i=0;i<3;i++){const v=lo+(hi-lo)*i/2,yy=y(v);ctx.strokeStyle=C.line;ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(padL,yy);ctx.lineTo(w-padR,yy);ctx.stroke();
    ctx.fillStyle=C.muted;ctx.textAlign='right';ctx.fillText(v.toFixed(o.dec),padL-5,yy);}
  if(o.band){ctx.globalAlpha=0.12;ctx.fillStyle=C.ok;const a=y(Math.min(hi,o.band[1])),b=y(Math.max(lo,o.band[0]));ctx.fillRect(padL,a,pw,b-a);ctx.globalAlpha=1;
    ctx.setLineDash([3,3]);ctx.strokeStyle=C.ok;ctx.globalAlpha=0.5;for(const bv of o.band){if(bv>lo&&bv<hi){ctx.beginPath();ctx.moveTo(padL,y(bv));ctx.lineTo(w-padR,y(bv));ctx.stroke();}}ctx.setLineDash([]);ctx.globalAlpha=1;}
  if(o.hl){ctx.setLineDash([4,3]);ctx.strokeStyle=C.warn;ctx.lineWidth=1.2;ctx.beginPath();ctx.moveTo(padL,y(o.hl));ctx.lineTo(w-padR,y(o.hl));ctx.stroke();ctx.setLineDash([]);}
  ctx.strokeStyle=C.line;ctx.beginPath();ctx.moveTo(x(0),padT);ctx.lineTo(x(0),padT+ph);ctx.stroke();
  for(const s of o.series){
    const d=s.data,len=Math.min(d.length,N);if(len<2)continue;
    ctx.beginPath();for(let k=0;k<len;k++){const j=k-(len-1),v=d[d.length-len+k];k?ctx.lineTo(x(j),y(v)):ctx.moveTo(x(j),y(v));}
    ctx.lineWidth=s.w||1.8;ctx.strokeStyle=s.color;ctx.lineJoin='round';ctx.setLineDash(s.dash||[]);ctx.stroke();ctx.setLineDash([]);
    if(s.main){const lv=d[d.length-1];ctx.beginPath();ctx.arc(x(0),y(lv),3.4,0,7);ctx.fillStyle=s.color;ctx.fill();
      if(o.fc&&Math.abs(o.fc.slope*30)>o.fc.sig){const fv=lv+o.fc.slope*F;ctx.beginPath();ctx.moveTo(x(0),y(lv));ctx.lineTo(x(F),y(clamp(fv,lo,hi)));ctx.setLineDash([4,3]);ctx.strokeStyle=s.color;ctx.globalAlpha=0.8;ctx.stroke();ctx.setLineDash([]);ctx.globalAlpha=1;}}
  }
  ctx.fillStyle=C.muted;ctx.textBaseline='alphabetic';ctx.textAlign='left';ctx.fillText('-'+N+' s',padL,h-3);ctx.textAlign='center';ctx.fillText('now',x(0),h-3);if(F){ctx.textAlign='right';ctx.fillText('+30 s',w-padR,h-3);}
}
const SHORT={normal:'Normal',lactate:'Lactate',overgrowth:'Overgrowth',o2drop:'Low O₂',o2high:'High O₂',occlusion:'Narrowing',heater:'Heater',bubbles:'Bubbles'};
export function drawBench(cvIn){
  const cv=cvIn||$('cv-bench'),{ctx,w,h}=fit(cv);ctx.clearRect(0,0,w,h);
  if(!BENCH.rows)return;
  const padL=34,padB=18,padT=18,pw=w-padL-6,ph=h-padB-padT,n=BENCH.rows.length,gw=pw/n;
  ctx.font='400 10px JetBrains Mono, monospace';ctx.textBaseline='middle';
  for(const v of [0,0.5,1]){const yy=padT+ph*(1-v);ctx.strokeStyle=C.line;ctx.beginPath();ctx.moveTo(padL,yy);ctx.lineTo(w-6,yy);ctx.stroke();ctx.fillStyle=C.muted;ctx.textAlign='right';ctx.fillText(Math.round(v*100)+'%',padL-4,yy);}
  BENCH.rows.forEach((r,i)=>{
    const x0=padL+gw*i+gw*0.12,bw=gw*0.38;
    [[r.off.inr,C.muted],[r.on.inr,C.accent]].forEach((b,k)=>{const bh=ph*b[0];ctx.fillStyle=b[1];ctx.fillRect(x0+k*bw,padT+ph-bh,bw-2,Math.max(1,bh));
      ctx.fillStyle=C.ink;ctx.textAlign='center';ctx.textBaseline='alphabetic';ctx.fillText(Math.round(b[0]*100),x0+k*bw+bw/2-1,padT+ph-bh-3);ctx.textBaseline='middle';});
    ctx.fillStyle=C.muted;ctx.textAlign='center';ctx.textBaseline='alphabetic';ctx.fillText(SHORT[r.key],padL+gw*i+gw/2,h-4);ctx.textBaseline='middle';
  });
  ctx.textAlign='right';ctx.fillStyle=C.muted;ctx.fillRect(w-150,4,8,8);ctx.fillStyle=C.ink;ctx.textBaseline='middle';ctx.fillText('AI off',w-96,8);
  ctx.fillStyle=C.accent;ctx.fillRect(w-80,4,8,8);ctx.fillStyle=C.ink;ctx.fillText('AI on',w-34,8);
}

export function withColors(c,fn){const old=C;C=c;try{return fn();}finally{C=old;}}

