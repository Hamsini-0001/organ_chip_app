// Machine learning: Isolation Forest and Random Forest written from scratch, plus training-data generation and evaluation.

import { CLASSES, FEATS, createSim, getRandom, setRandom } from './sim.js';
import { mulberry } from './util.js';

const cFn=n=>n<=1?0:n===2?1:2*(Math.log(n-1)+0.5772156649)-2*(n-1)/n;
function buildIso(data,nT,psi,r){
  const n=data.length,d=data[0].length,hl=Math.ceil(Math.log2(psi)),trees=[];
  function grow(rows,dep){
    if(dep>=hl||rows.length<=1)return {s:rows.length};
    for(let tries=0;tries<d*2;tries++){
      const f=Math.floor(r()*d);let mn=Infinity,mx=-Infinity;
      for(const x of rows){const v=x[f];if(v<mn)mn=v;if(v>mx)mx=v;}
      if(mx-mn<1e-9)continue;
      const sp=mn+r()*(mx-mn),L=[],R=[];
      for(const x of rows)(x[f]<sp?L:R).push(x);
      return {f,sp,l:grow(L,dep+1),r:grow(R,dep+1)};
    }
    return {s:rows.length};
  }
  for(let t=0;t<nT;t++){const sub=[];for(let i=0;i<Math.min(psi,n);i++)sub.push(data[Math.floor(r()*n)]);trees.push(grow(sub,0));}
  const path=(x,nd,dep)=>nd.s!==undefined?dep+cFn(nd.s):path(x,x[nd.f]<nd.sp?nd.l:nd.r,dep+1);
  const psiE=Math.min(psi,n);
  return {trees,score(x){let s=0;for(const t of trees)s+=path(x,t,0);return Math.pow(2,-(s/trees.length)/cFn(psiE));}};
}
function buildRF(X,y,nC,nT,maxD,r){
  const n=X.length,d=X[0].length,mtry=5;
  const gini=(c,tot)=>{let g=1;for(const k of c){const p=k/tot;g-=p*p;}return g;};
  const dist=(rows,c)=>({p:c.map(v=>v/rows.length)});
  function grow(rows,dep){
    const c=new Array(nC).fill(0);for(const i of rows)c[y[i]]++;
    if(dep>=maxD||rows.length<6||c.some(v=>v===rows.length))return dist(rows,c);
    let best=null,bg=gini(c,rows.length)*rows.length;
    for(let m=0;m<mtry;m++){
      const f=Math.floor(r()*d);
      for(let k=0;k<8;k++){
        const th=X[rows[Math.floor(r()*rows.length)]][f];
        const cl=new Array(nC).fill(0),cr=new Array(nC).fill(0);let nl=0;
        for(const i of rows){if(X[i][f]<th){cl[y[i]]++;nl++;}else cr[y[i]]++;}
        const nr=rows.length-nl;if(nl<2||nr<2)continue;
        const g=gini(cl,nl)*nl+gini(cr,nr)*nr;
        if(g<bg){bg=g;best={f,th};}
      }
    }
    if(!best)return dist(rows,c);
    const L=[],R=[];for(const i of rows)(X[i][best.f]<best.th?L:R).push(i);
    return {f:best.f,th:best.th,l:grow(L,dep+1),r:grow(R,dep+1)};
  }
  const trees=[];
  for(let t=0;t<nT;t++){const rows=[];for(let i=0;i<n;i++)rows.push(Math.floor(r()*n));trees.push(grow(rows,0));}
  return {trees,predict(x){
    const p=new Array(nC).fill(0);
    for(const t of trees){let nd=t;while(!nd.p)nd=x[nd.f]<nd.th?nd.l:nd.r;for(let i=0;i<nC;i++)p[i]+=nd.p[i];}
    return p.map(v=>v/trees.length);}};
}
const quant=(arr,q)=>{const s=arr.slice().sort((a,b)=>a-b);return s[Math.min(s.length-1,Math.max(0,Math.floor(q*(s.length-1))))];};

function faultParams(id,r){
  switch(id){
    case 'lactate':return {acid:3.5+r()*2};
    case 'overgrowth':return {load:3+r()*1.6};
    case 'o2drop':return {o2:5.3+r()*0.5};
    case 'o2high':return {o2:8.8+r()*0.7};
    case 'occlusion':return {occl:50+r()*30};
    case 'heater':return {heat:(r()<0.5?-1:1)*(2.5+r()*2.5)};
    case 'bubbles':return {bubble:true};
    default:return {};
  }
}
/* runs one headless episode and returns feature vectors sampled after the fault has had 25 s to show */
function episode(cls,seed,ai){
  const old=getRandom();setRandom(mulberry(seed));
  try{
    const r=getRandom(),base=cls==='normal'?30+r()*60:35+r()*45,load=0.75+r()*0.7;
    const sim=createSim({p:{base:Math.round(base),load},ai,wantFeat:true});
    sim.warm(60);
    Object.assign(sim.P,faultParams(cls,r));
    const out=[];
    for(let s=1;s<=120;s++){sim.run(1);if(s>=25&&s%2===0&&sim.A.feat)out.push(sim.A.feat.slice());}
    return out;
  }finally{setRandom(old);}
}
export function trainModels(){
  const t0=performance.now();
  const normalX=[],X=[],y=[];
  for(let i=0;i<24;i++){const f=episode('normal',100+i,i%4!==0);for(const v of f){normalX.push(v);X.push(v);y.push(0);}}
  for(let c=1;c<CLASSES.length;c++)for(let i=0;i<8;i++){const f=episode(CLASSES[c].id,1000*c+i,i%2===0);for(const v of f){X.push(v);y.push(c);}}
  const r=mulberry(42);
  const iso=buildIso(normalX,100,256,r);
  const trainScores=normalX.map(x=>iso.score(x));
  const thr=quant(trainScores,0.99)+0.005;
  const rf=buildRF(X,y,CLASSES.length,60,9,r);
  // normal baseline statistics
  const d=FEATS.length,mean=[],sd=[],lo=[],hi=[];
  for(let j=0;j<d;j++){const col=normalX.map(x=>x[j]),m=col.reduce((a,b)=>a+b,0)/col.length;
    mean.push(m);sd.push(Math.max(1e-6,Math.sqrt(col.reduce((a,b)=>a+(b-m)*(b-m),0)/col.length)));lo.push(quant(col,0.01));hi.push(quant(col,0.99));}
  // held-out evaluation on episodes the models never saw
  let rfOk=0,rfN=0,fault=0,faultFlag=0,norm=0,normFlag=0;const perCls=[];
  for(let c=0;c<CLASSES.length;c++){let ok=0,n=0;
    for(let i=0;i<3;i++){const f=episode(CLASSES[c].id,90000+c*10+i,i!==1);
      for(const v of f){const p=rf.predict(v);let bi=0;for(let k=1;k<p.length;k++)if(p[k]>p[bi])bi=k;
        n++;if(bi===c)ok++;const flag=iso.score(v)>thr;if(c===0){norm++;if(flag)normFlag++;}else{fault++;if(flag)faultFlag++;}}}
    perCls.push(n?ok/n:0);rfOk+=ok;rfN+=n;}
  return {iso,rf,thr,mean,sd,lo,hi,
    featZ:f=>f.map((v,j)=>(v-mean[j])/sd[j]),
    eval:{rfAcc:rfOk/rfN,perCls,faultRate:faultFlag/Math.max(1,fault),fpRate:normFlag/Math.max(1,norm),nTrain:X.length,nNormal:normalX.length,ms:Math.round(performance.now()-t0)}};
}
