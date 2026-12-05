// 3D virtual chip (Three.js) with custom orbit controls.

import * as THREE from 'three';
import { C } from './charts.js';
import { TOP } from './sim.js';
import { $, clamp, lerp, mulberry } from './util.js';

export function makeViewer(){
  const host=$('v3d'),labelsEl=$('v3dLabels'),wrap=$('v3dWrap');
  if(!THREE||!THREE.WebGLRenderer){host.innerHTML='<div class="nowebgl">The 3D library could not load, so the chip is not shown. Every other panel still works.</div>';return null;}
  let renderer;
  try{renderer=new THREE.WebGLRenderer({antialias:true,alpha:true});}
  catch(e){host.innerHTML='<div class="nowebgl">This browser cannot create a WebGL view, so the 3D chip is not shown. Every other panel still works.</div>';return null;}
  renderer.setPixelRatio(Math.min(2,window.devicePixelRatio||1));
  host.appendChild(renderer.domElement);
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(40,1,0.1,200);
  scene.add(new THREE.HemisphereLight(0xffffff,0xb9c6cb,1.0));
  const dl=new THREE.DirectionalLight(0xffffff,0.85);dl.position.set(6,10,8);scene.add(dl);
  const dl2=new THREE.DirectionalLight(0xdff3ff,0.4);dl2.position.set(-8,4,6);scene.add(dl2);
  const dl3=new THREE.DirectionalLight(0xffffff,0.4);dl3.position.set(0,6,-8);scene.add(dl3);
  const chip=new THREE.Group();scene.add(chip);

  /* studio-style reflection map so glass and chrome pick up soft highlights */
  const envTex=(()=>{const c=document.createElement('canvas');c.width=512;c.height=256;const g=c.getContext('2d');
    const gr=g.createLinearGradient(0,0,0,256);gr.addColorStop(0,'#ffffff');gr.addColorStop(0.45,'#e8eef0');gr.addColorStop(0.5,'#9aa8ae');gr.addColorStop(1,'#dfe6e8');
    g.fillStyle=gr;g.fillRect(0,0,512,256);g.fillStyle='rgba(255,255,255,.95)';for(const x of [60,190,330,450])g.fillRect(x,40,50,60);
    g.fillStyle='rgba(60,80,90,.55)';for(const x of [120,270,400])g.fillRect(x,110,30,50);
    const t=new THREE.CanvasTexture(c);t.mapping=THREE.EquirectangularReflectionMapping;return t;})();
  const glassMat=(op,ds)=>new THREE.MeshPhongMaterial({color:0xd6eef2,transparent:true,opacity:op,shininess:120,specular:0xffffff,depthWrite:false,envMap:envTex,reflectivity:0.22,combine:THREE.AddOperation,side:ds?THREE.DoubleSide:THREE.FrontSide});
  const chromeMat=()=>new THREE.MeshStandardMaterial({color:0xeef3f5,metalness:1,roughness:0.14,envMap:envTex});
  const edgeMat=new THREE.LineBasicMaterial({color:0x6aa4b0,transparent:true,opacity:0.55});
  const fluidMat=op=>new THREE.MeshPhongMaterial({color:0x5fc9c9,transparent:true,opacity:op||0.45,shininess:90,specular:0xffffff,depthWrite:false});
  function box(w,h,d,x,y,z,mat,edges,order){
    const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);m.position.set(x,y,z);if(order)m.renderOrder=order;chip.add(m);
    if(edges){const e=new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry),edgeMat);e.position.copy(m.position);chip.add(e);}
    return m;
  }
  /* silver base plate and feet (also the heater plate) */
  const heater=box(10.2,0.2,3.0,0,-1.3,0,chromeMat(),false,0);
  /* layers, top to bottom */
  box(8.2,0.3,2.5,0,0.65,0,glassMat(0.14),true,4);                          // 1 upper glass layer
  const fluidTop=box(7.6,0.5,2.0,0,0.25,0,fluidMat(0.42),false,2);          // 2 top (apical) channel
  const fluidBot=box(7.6,0.35,1.8,0,-0.625,0,fluidMat(0.5),false,2);        // 6 bottom (vascular) channel
  box(7.2,0.3,2.0,0,-0.25,0,new THREE.MeshPhongMaterial({color:0xa86a5e,transparent:true,opacity:0.6,depthWrite:false}),true,2);    // 4 tissue chamber (stroma)
  box(7.4,0.05,2.1,0,-0.425,0,new THREE.MeshPhongMaterial({color:0xffffff,transparent:true,opacity:0.55,depthWrite:false}),false,2); // 5 porous membrane
  box(8.2,0.28,2.5,0,-0.97,0,glassMat(0.14),true,4);                        // 7 lower glass layer
  box(8.2,1.3,0.3,0,-0.15,-1.15,glassMat(0.22),true,4);                     // back wall
  box(8.2,1.3,0.3,0,-0.15,1.15,glassMat(0.08),true,4);                      // front wall, very clear
  for(const sx of [4.0,-4.0])box(0.2,1.3,2.0,sx,-0.15,0,glassMat(0.2),true,4);

  /* cells */
  const dummy=new THREE.Object3D(),sph=new THREE.SphereGeometry(1,14,10),sr=mulberry(11);
  const epiN=35*8,epi=new THREE.InstancedMesh(sph,new THREE.MeshPhongMaterial({color:0xffffff,shininess:80,specular:0x888888}),epiN),epiX=[];
  for(let i=0;i<epiN;i++){const ix=i%35,iz=Math.floor(i/35),x=-3.4+ix*0.2+(iz%2)*0.05,z=-0.77+iz*0.22;
    dummy.position.set(x,-0.02,z);dummy.scale.set(0.1,0.17,0.1);dummy.updateMatrix();epi.setMatrixAt(i,dummy.matrix);epiX.push(x);epi.setColorAt(i,new THREE.Color(1,1,1));}
  chip.add(epi);
  const domeN=260,dome=new THREE.InstancedMesh(sph,new THREE.MeshPhongMaterial({color:0xffffff,transparent:true,opacity:0.3,shininess:140,specular:0xffffff,depthWrite:false}),domeN);
  for(let i=0;i<domeN;i++){dummy.position.set(-3.4+sr()*6.8,0.14+sr()*0.07,-0.85+sr()*1.7);const r=0.07+sr()*0.04;dummy.scale.set(r,r,r);dummy.updateMatrix();dome.setMatrixAt(i,dummy.matrix);}
  dome.renderOrder=3;chip.add(dome);
  const stN=44,st=new THREE.InstancedMesh(sph,new THREE.MeshPhongMaterial({color:0xffffff,shininess:90,specular:0xaaaaaa}),stN);
  for(let i=0;i<stN;i++){dummy.position.set(-3.3+sr()*6.6,-0.37+sr()*0.2,-0.9+sr()*1.8);const r=0.06+sr()*0.07;dummy.scale.set(r,r,r);dummy.updateMatrix();st.setMatrixAt(i,dummy.matrix);
    const u=sr();st.setColorAt(i,new THREE.Color().setHSL(u<0.4?0.92:u<0.75?0.99:0.72,0.6,0.5));}
  chip.add(st);
  const fib=[];for(let i=0;i<170;i++){const x=-3.5+sr()*7,y=-0.39+sr()*0.26,z=-0.95+sr()*1.9;fib.push(x,y,z,x+0.3+sr()*0.5,y+sr()*0.08-0.04,z+sr()*0.4-0.2);}
  const fg=new THREE.BufferGeometry();fg.setAttribute('position',new THREE.Float32BufferAttribute(fib,3));
  chip.add(new THREE.LineSegments(fg,new THREE.LineBasicMaterial({color:0xe3ad6c,transparent:true,opacity:0.6})));
  const enN=26*3,en=new THREE.InstancedMesh(sph,new THREE.MeshPhongMaterial({color:0x8a4fa8,shininess:70}),enN);
  for(let i=0;i<enN;i++){dummy.position.set(-3.2+(i%26)*0.25,-0.485,-0.35+Math.floor(i/26)*0.35);dummy.scale.set(0.12,0.035,0.12);dummy.updateMatrix();en.setMatrixAt(i,dummy.matrix);}
  chip.add(en);

  /* four glass ports with ribbed bands and chrome caps */
  const portFluids=[],tubeFluids=[],capY={};
  function port(key,x,z,r,h,yc){
    const g=new THREE.Mesh(new THREE.CylinderGeometry(r,r,h,44,1,true),glassMat(0.2,true));g.position.set(x,yc,z);g.renderOrder=4;chip.add(g);
    for(const k of [0.22,0.5,0.76]){const t=new THREE.Mesh(new THREE.TorusGeometry(r,0.02,8,44),glassMat(0.55));t.rotation.x=Math.PI/2;t.position.set(x,yc-h/2+h*k,z);t.renderOrder=4;chip.add(t);}
    const fh=h*0.62,f=new THREE.Mesh(new THREE.CylinderGeometry(r*0.9,r*0.9,fh,32),fluidMat(0.5));f.position.set(x,yc-h/2+0.05+fh/2,z);f.renderOrder=2;chip.add(f);portFluids.push(f);
    const top=yc+h/2,cap=new THREE.Mesh(new THREE.CylinderGeometry(r*1.1,r*1.1,0.22,44),chromeMat());cap.position.set(x,top+0.11,z);chip.add(cap);
    const cap2=new THREE.Mesh(new THREE.CylinderGeometry(r*0.86,r*0.86,0.1,44),chromeMat());cap2.position.set(x,top+0.27,z);chip.add(cap2);
    const foot=new THREE.Mesh(new THREE.CylinderGeometry(r*1.75,r*1.95,0.3,48),chromeMat());foot.position.set(x,-1.3,z);chip.add(foot);
    capY[key]=top+0.4;
  }
  port('tl',-4.0,-1.3,0.44,2.4,0.05);port('tr',4.0,-1.3,0.44,2.4,0.05);   // back ports: top channel inlet and outlet
  port('bl',-4.0,1.15,0.52,2.5,0.1);port('br',4.0,1.15,0.52,2.5,0.1);     // front ports: bottom channel inlet and outlet

  /* pump, tubes, collector */
  const pump=new THREE.Mesh(new THREE.BoxGeometry(1.8,1.6,1.8),new THREE.MeshPhongMaterial({color:0x4a5a60,shininess:60}));pump.position.set(-9.6,-0.1,-0.3);chip.add(pump);
  const plunger=new THREE.Mesh(new THREE.BoxGeometry(0.9,0.2,0.2),chromeMat());plunger.position.set(-10.9,-0.1,-0.3);chip.add(plunger);
  const led=new THREE.Mesh(new THREE.SphereGeometry(0.1,12,10),new THREE.MeshBasicMaterial({color:0x3cc4bb}));led.position.set(-9.6,0.75,0.62);chip.add(led);
  box(1.4,1.5,1.6,9.6,-0.1,-0.3,glassMat(0.3),true,4);
  function tube(pts,r){
    const curve=new THREE.CatmullRomCurve3(pts.map(p=>new THREE.Vector3(p[0],p[1],p[2])));
    const o=new THREE.Mesh(new THREE.TubeGeometry(curve,40,r,14,false),glassMat(0.3,true));o.renderOrder=4;chip.add(o);
    const f=new THREE.Mesh(new THREE.TubeGeometry(curve,40,r*0.72,12,false),fluidMat(0.6));f.renderOrder=2;chip.add(f);tubeFluids.push(f);
  }
  const mir=a=>a.map(p=>[-p[0],p[1],p[2]]);
  const tTop=[[-8.7,0.0,-1.3],[-6.9,0.05,-1.3],[-5.7,0.45,-1.3],[-4.8,0.95,-1.3],[-4.3,0.98,-1.3]];
  const tBot=[[-8.7,-0.7,0.5],[-6.8,-0.9,1.3],[-5.4,-0.5,1.5],[-4.6,-0.25,1.3]];
  tube(tTop,0.33);tube(mir(tTop),0.33);tube(tBot,0.2);tube(mir(tBot),0.2);

  /* wedges that narrow the top channel */
  const shp=new THREE.Shape();shp.moveTo(-1.3,0);shp.lineTo(-0.45,1);shp.lineTo(0.45,1);shp.lineTo(1.3,0);shp.lineTo(-1.3,0);
  const wg=new THREE.ExtrudeGeometry(shp,{depth:0.5,bevelEnabled:false});wg.rotateX(Math.PI/2);wg.translate(0,0.5,0);
  const wmat=new THREE.MeshPhongMaterial({color:0x3b5a63,side:THREE.DoubleSide});
  const wedgeA=new THREE.Mesh(wg,wmat),wedgeB=new THREE.Mesh(wg,wmat);
  wedgeA.position.set(0,0,1.0);wedgeB.position.set(0,0,-1.0);chip.add(wedgeA,wedgeB);

  /* soft contact shadow */
  const shTex=(()=>{const c=document.createElement('canvas');c.width=c.height=128;const g=c.getContext('2d'),rg=g.createRadialGradient(64,64,4,64,64,62);
    rg.addColorStop(0,'rgba(40,60,70,.4)');rg.addColorStop(1,'rgba(40,60,70,0)');g.fillStyle=rg;g.fillRect(0,0,128,128);return new THREE.CanvasTexture(c);})();
  const shadow=new THREE.Mesh(new THREE.PlaneGeometry(26,8),new THREE.MeshBasicMaterial({map:shTex,transparent:true,depthWrite:false}));
  shadow.rotation.x=-Math.PI/2;shadow.position.set(0,-1.45,0);shadow.renderOrder=-1;chip.add(shadow);

  /* tracer particles coloured by local speed, and ball-and-stick molecules */
  const circ=(()=>{const c=document.createElement('canvas');c.width=c.height=64;const g=c.getContext('2d'),rg=g.createRadialGradient(32,32,2,32,32,30);
    rg.addColorStop(0,'rgba(255,255,255,1)');rg.addColorStop(0.6,'rgba(255,255,255,.9)');rg.addColorStop(1,'rgba(255,255,255,0)');g.fillStyle=rg;g.fillRect(0,0,64,64);return new THREE.CanvasTexture(c);})();
  const NPT=170,NPB=100,NW=NPT+NPB,NMT=10,NMB=6,NM=NMT+NMB,wp=[],mp=[];
  for(let i=0;i<NW;i++)wp.push({ch:i<NPT?0:1,s:Math.random(),zr:Math.random()*2-1,yr:Math.random()});
  const wpos=new Float32Array(NW*3),wcol=new Float32Array(NW*3);
  const wgeo=new THREE.BufferGeometry();wgeo.setAttribute('position',new THREE.BufferAttribute(wpos,3));wgeo.setAttribute('color',new THREE.BufferAttribute(wcol,3));
  const wpts=new THREE.Points(wgeo,new THREE.PointsMaterial({size:0.13,map:circ,vertexColors:true,transparent:true,depthWrite:false}));wpts.renderOrder=5;wpts.frustumCulled=false;chip.add(wpts);
  const goldMat=new THREE.MeshPhongMaterial({color:0xe0b043,shininess:110,specular:0xffffff,transparent:true,opacity:1}),rodMat=new THREE.MeshPhongMaterial({color:0xb98a2a,transparent:true,opacity:1}),ball=new THREE.SphereGeometry(0.06,12,10),rod=new THREE.CylinderGeometry(0.016,0.016,1,6);
  function molecule(){
    const g=new THREE.Group(),pts=[[-0.2,0,0],[-0.07,0.11,0.03],[0.08,0.02,-0.05],[0.21,0.13,0.02]].map(p=>[p[0]+(Math.random()-0.5)*0.06,p[1]+(Math.random()-0.5)*0.06,p[2]+(Math.random()-0.5)*0.06]);
    pts.forEach(p=>{const b=new THREE.Mesh(ball,goldMat);b.position.set(p[0],p[1],p[2]);g.add(b);});
    for(let i=0;i<3;i++){const a=new THREE.Vector3(pts[i][0],pts[i][1],pts[i][2]),c=new THREE.Vector3(pts[i+1][0],pts[i+1][1],pts[i+1][2]),d=c.clone().sub(a),m=new THREE.Mesh(rod,rodMat);
      m.position.copy(a.clone().add(c).multiplyScalar(0.5));m.scale.set(1,d.length(),1);m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),d.normalize());g.add(m);}
    g.renderOrder=6;chip.add(g);return g;
  }
  for(let i=0;i<NM;i++)mp.push({ch:i<NMT?0:1,s:Math.random(),zr:Math.random()*1.6-0.8,yr:Math.random(),g:molecule()});
  const bubble=new THREE.Mesh(new THREE.SphereGeometry(0.26,18,14),new THREE.MeshPhongMaterial({color:0xffffff,transparent:true,opacity:0.8,shininess:120,specular:0xffffff}));
  bubble.scale.set(1.3,1,1);bubble.visible=false;bubble.renderOrder=6;chip.add(bubble);
  const trap=s=>{const d=Math.abs(s-0.5)*7.6;return d<=0.45?1:d>=1.3?0:(1.3-d)/0.85;};
  const XS=s=>-3.8+7.6*s,tmpC=new THREE.Color();

  /* sensors */
  let sim_=null;
  const SENS=[
    {ch:'q',pos:[-3.0,0.25,0],txt:()=>'Flow '+sim_.M.q.toFixed(1)},
    {ch:'DO',pos:[1.0,0.25,0.5],txt:()=>'O₂ '+sim_.M.DO.toFixed(2)},
    {ch:'pH',pos:[3.0,0.25,-0.4],txt:()=>'pH '+sim_.M.pH.toFixed(2)},
    {ch:'T',pos:[0,-0.97,0.9],txt:()=>sim_.M.T.toFixed(1)+' °C'},
    {ch:'P',pos:[-3.3,-0.625,0.3],txt:()=>'P '+sim_.M.P.toFixed(1)+' kPa'}
  ];
  for(const s of SENS){s.mesh=new THREE.Mesh(new THREE.SphereGeometry(0.14,16,12),new THREE.MeshBasicMaterial({color:0x12803f}));s.mesh.position.set(s.pos[0],s.pos[1],s.pos[2]);s.mesh.renderOrder=7;chip.add(s.mesh);}

  /* labels */
  const labels=[];
  function mk(text,cls,pos,dx,dy,kind){const el=document.createElement('div');el.className='lb '+cls;el.textContent=text;labelsEl.appendChild(el);
    const L={el,pos:new THREE.Vector3(pos[0],pos[1],pos[2]),dx:dx||0,dy:dy||0,kind,last:text};labels.push(L);return L;}
  mk('INLET','port',[-4.0,capY.tl,-1.3],0,0,'port');mk('OUTLET','port',[4.0,capY.tr,-1.3],0,0,'port');
  mk('INLET','port',[-4.0,capY.bl,1.15],0,0,'port');mk('OUTLET','port',[4.0,capY.br,1.15],0,0,'port');
  mk('Virtual pump','',[-9.6,0.85,-0.3],0,0,'port');mk('Collector','',[9.6,0.85,-0.3],0,0,'port');
  mk('Heater plate','',[0,-1.3,1.6],0,22,'port');

  /* orbit controls */
  const DEF={theta:1.45,phi:1.3};
  let theta=DEF.theta,phi=DEF.phi,rad=14,zoomed=false,engaged=false,idle=9,pinch0=0;
  const tgt=new THREE.Vector3(0,0.05,0),ptrs=new Map();
  function fitRad(){const a=Math.max(0.5,host.clientWidth/Math.max(1,host.clientHeight));return clamp(14.5/(Math.tan(20*Math.PI/180)*Math.min(a,2.4)),12,36);}
  host.addEventListener('pointerdown',e=>{try{host.setPointerCapture(e.pointerId);}catch(x){}
    ptrs.set(e.pointerId,{x:e.clientX,y:e.clientY});engaged=true;idle=0;
    if(ptrs.size===2){const [a,b]=[...ptrs.values()];pinch0=Math.hypot(a.x-b.x,a.y-b.y);}});
  host.addEventListener('pointermove',e=>{const p=ptrs.get(e.pointerId);if(!p)return;
    const dx=e.clientX-p.x,dy=e.clientY-p.y;p.x=e.clientX;p.y=e.clientY;idle=0;
    if(ptrs.size===1){theta+=dx*0.008;phi=clamp(phi-dy*0.008,0.12,Math.PI-0.12);}
    else if(ptrs.size===2){const [a,b]=[...ptrs.values()],d=Math.hypot(a.x-b.x,a.y-b.y);if(d>0&&pinch0>0){rad=clamp(rad*pinch0/d,6,40);zoomed=true;}pinch0=d;}});
  const up=e=>{ptrs.delete(e.pointerId);};
  host.addEventListener('pointerup',up);host.addEventListener('pointercancel',up);host.addEventListener('pointerleave',()=>{engaged=false;});
  host.addEventListener('wheel',e=>{if(!engaged)return;e.preventDefault();rad=clamp(rad*(1+e.deltaY*0.001),6,40);zoomed=true;idle=0;},{passive:false});
  const resetView=()=>{theta=DEF.theta;phi=DEF.phi;zoomed=false;rad=fitRad();idle=9;};
  host.addEventListener('dblclick',resetView);
  host.tabIndex=0;
  host.addEventListener('keydown',e=>{const k=e.key;if(k==='ArrowLeft')theta-=0.1;else if(k==='ArrowRight')theta+=0.1;else if(k==='ArrowUp')phi=clamp(phi-0.1,0.12,Math.PI-0.12);else if(k==='ArrowDown')phi=clamp(phi+0.1,0.12,Math.PI-0.12);else return;e.preventDefault();idle=0;});
  function resize(){const w=Math.max(10,host.clientWidth),h=Math.max(10,host.clientHeight);renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();if(!zoomed)rad=fitRad();}
  resize();if(window.ResizeObserver)new ResizeObserver(resize).observe(host);else window.addEventListener('resize',resize);

  let lastCol=0;const pv=new THREE.Vector3(),cream=new THREE.Color(0.99,0.94,0.9),rose=new THREE.Color(0.93,0.4,0.4);
  function recolor(S){
    for(let i=0;i<epiN;i++){const g=Math.exp(-Math.pow(epiX[i]/2.2,2)),mf=clamp(0.06+0.3*g+S.stress*(0.25+0.65*g),0,1);
      tmpC.copy(cream).lerp(rose,mf);epi.setColorAt(i,tmpC);}
    epi.instanceColor.needsUpdate=true;
  }
  const fluidHue=pH=>(pH<=7.4?lerp(95,182,clamp((pH-7.0)/0.4,0,1)):lerp(182,255,clamp((pH-7.4)/0.4,0,1)))/360;

  return {
    resetView,
    render(sim,dtReal,speed,paused,opts){
      sim_=sim;const S=sim.S,dt=Math.min(0.1,dtReal),dtv=paused?0:dt*Math.sqrt(speed);
      if(opts.auto&&ptrs.size===0&&idle>3&&!paused)theta+=0.1*dt;idle+=dt;
      camera.position.set(tgt.x+rad*Math.sin(phi)*Math.cos(theta),tgt.y+rad*Math.cos(phi),tgt.z+rad*Math.sin(phi)*Math.sin(theta));camera.lookAt(tgt);
      // medium colour follows pH
      tmpC.setHSL(fluidHue(S.pH),0.55,0.55);
      fluidTop.material.color.copy(tmpC);fluidBot.material.color.copy(tmpC);for(const f of portFluids)f.material.color.copy(tmpC);for(const f of tubeFluids)f.material.color.copy(tmpC);
      // heater plate glow
      const dT=S.T-37,k=clamp(Math.abs(dT)/4,0,1)*0.9;heater.material.emissive.setRGB(dT>0?k:0.1*k,0.25*k,dT>0?0:k);
      // narrowing wedges
      const t=S.occl;wedgeA.visible=wedgeB.visible=S.occl>0.02;wedgeA.scale.set(1,1,-Math.max(0.001,t));wedgeB.scale.set(1,1,Math.max(0.001,t));
      // tracers move at the local channel velocity
      for(let i=0;i<NW;i++){const p=wp[i],top=p.ch===0,w=top?1-S.occl*trap(p.s):1,vl=(top?S.v1:S.v2)/w,prof=1.5*(1-0.9*p.zr*p.zr);
        p.s+=vl*prof*dtv/TOP.L;if(p.s>=1){p.s-=1;p.zr=Math.random()*2-1;p.yr=Math.random();}
        wpos[i*3]=XS(p.s);wpos[i*3+1]=top?0.08+p.yr*0.34:-0.76+p.yr*0.22;wpos[i*3+2]=top?p.zr*0.92*w:p.zr*0.8;
        tmpC.setHSL(0.62*(1-clamp(vl*prof/6,0,1)),0.9,0.5);wcol[i*3]=tmpC.r;wcol[i*3+1]=tmpC.g;wcol[i*3+2]=tmpC.b;}
      wgeo.attributes.position.needsUpdate=true;wgeo.attributes.color.needsUpdate=true;
      for(const p of mp){const top=p.ch===0,w=top?1-S.occl*trap(p.s):1,vl=(top?S.v1:S.v2)/w;
        p.s+=vl*0.9*dtv/TOP.L;if(p.s>=1){p.s-=1;p.zr=Math.random()*1.6-0.8;p.yr=Math.random();}
        p.g.position.set(XS(p.s),top?0.12+p.yr*0.28:-0.74+p.yr*0.18,top?p.zr*0.8*w:p.zr*0.7);p.g.rotation.y+=dtv*0.6;}
      const mo=clamp(S.DO/6.5,0.25,1);goldMat.opacity=mo;rodMat.opacity=mo;
      bubble.visible=S.bub;if(S.bub)bubble.position.set(XS(S.bubS),0.25,0);
      plunger.position.x=-10.9+0.25*Math.sin(S.vol*6);led.material.color.setHex(S.purge>0?0xe0b040:(sim.ai?0x3cc4bb:0x8aa3aa));
      const cols=[0x12803f,0xe0a020,0xe04040];
      for(const s of SENS){const lv=sim.ST[s.ch].level;s.mesh.material.color.setHex(cols[lv]);s.mesh.scale.setScalar(lv?1+0.25*Math.sin(performance.now()/160):1);}
      const now=performance.now();if(now-lastCol>250){lastCol=now;recolor(S);}
      const w=host.clientWidth,h=host.clientHeight;camera.updateMatrixWorld();
      for(const L of labels){const on=opts.ports;pv.copy(L.pos).project(camera);
        const vis=on&&pv.z<1;L.el.style.display=vis?'':'none';
        if(vis)L.el.style.transform=`translate(${(pv.x*0.5+0.5)*w+L.dx}px,${(-pv.y*0.5+0.5)*h+L.dy}px) translate(-50%,-110%)`;}
      renderer.render(scene,camera);
    }
  };
}

