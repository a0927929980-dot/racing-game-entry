import * as T from '../../game/vendor/three.module.min.js';
import { batch } from './meshBatch3d.js';
import { addLandscape } from './worldBiomes3d.js';

function texture(w,h,draw) {
  const c=document.createElement('canvas'); c.width=w; c.height=h;
  draw(c.getContext('2d'),w,h);
  const t=new T.CanvasTexture(c); t.colorSpace=T.SRGBColorSpace;
  t.wrapS=t.wrapT=T.RepeatWrapping; t.anisotropy=4; return t;
}
export function createTrackWorld(scene,track) {
  const city=track.id==='night_city', desert=track.id==='desert_offroad';
  const mountain=!city&&!desert, half=track.width/2, L=track.totalLength;
  const fog=city?0x766989:desert?0xf0af83:0x86a6b1;
  let seed=city?2309:desert?9907:2386;
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223|0)>>>0)/4294967296;
  const root=new T.Group(), plans=batch(), materials=[], textures=[];
  scene.add(root); scene.background=new T.Color(fog); scene.fog=new T.Fog(fog,city?360:490,city?2300:3000);
  const sun=new T.DirectionalLight(desert?0xffe0aa:city?0xf5eaff:0xffe6c6,desert?2.05:1.65);
  sun.position.set(-500,680,390); root.add(sun);
  const hemi=new T.HemisphereLight(city?0xcce8ff:0xdeefff,desert?0xad735a:0x6e8298,1.5); root.add(hemi);
  function tex(w,h,draw){const t=texture(w,h,draw);textures.push(t);return t;}
  function mat(kind,options={}) {
    const m=new kind({vertexColors:true,side:T.DoubleSide,...options}); materials.push(m); return m;
  }
  const lit=mat(T.MeshLambertMaterial), neon=mat(T.MeshBasicMaterial);
  const roadMap=tex(512,512,(g,w,h)=>{
    const data=g.createImageData(w,h), base=desert?[112,88,79]:city?[55,65,83]:[54,69,77];
    for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
      const i=(y*w+x)*4, line=(x%89<20?-2:0)+(x%151<33?2:0), v=(random()-.5)*19+line;
      for(let k=0;k<3;k++) data.data[i+k]=base[k]+v;
      data.data[i+3]=255;
    }
    g.putImageData(data,0,0);
    for(let i=0;i<530;i++){
      const x=random()*w,y=random()*h;
      g.strokeStyle=i%5?'rgba(7,12,18,.15)':'rgba(191,213,223,.18)';
      g.beginPath();g.moveTo(x,y);g.lineTo(x+.25,y+2+random()*14);g.stroke();
    }
    for(let i=0;i<360;i++){
      const x=random()*w,y=random()*h;
      g.fillStyle=desert?'rgba(38,23,20,.10)':i%3?'rgba(156,181,202,.08)':'rgba(172,134,190,.09)';
      g.fillRect(x,y,1+random()*3,3+random()*68);
    }
  });
  const road=mat(T.MeshPhongMaterial,{map:roadMap,shininess:city?42:30,specular:desert?0x33302f:0x788d9f});
  function p(s,d,y=0) {
    const a=track.sampleAtS(s,d);
    return [a.x,track.groundZ(s,d)+y,a.y];
  }
  function top(m,c,s,t,a,b,h=0,k=h,uv){
    plans.face(m,c,p(s,a,h),p(s,b,h),p(t,b,k),p(t,a,k),uv);
  }
  function strip(m,c,s,t,a,b,y,z) {
    plans.face(m,c,p(s,a,y),p(s,b,z),p(t,b,z),p(t,a,y));
  }
  const edge=city?'#50dce5':desert?'#eeb864':'#a4dde2';
  const outer=half+track.curbWidth;
  const n=Math.ceil(L/16);
  for(let i=0;i<n;i++) {
    const s=L*i/n,t=L*(i+1)/n;
    top(road,'#ffffff',s,t,-half,half,0,0,[0,s/140,1,s/140,1,t/140,0,t/140]);
    for(const side of [-1,1]) {
      const pit=side===1 && (s>track.pitLane.start-18 || s<track.pitLane.end+16);
      const d=side*outer+(pit?44:0);
      if(!pit)top(lit,(i%4<2)?'#f2e7d8':city?'#e44769':desert?'#c95630':'#c85844',s,t,half*side,d,.28);
      top(lit,'#ebdfca',s,t,(half-1.7)*side,(half-3.2)*side,.24);
      top(lit,'#566172',s,t,d,d+side*9,.18);
      strip(lit,'#424b59',s,t,d+side*7,d+side*8,0,5.8);
      strip(neon,i%9<7?edge:'#334854',s,t,d+side*7.1,d+side*7.19,4.4,5.5);
      top(lit,'#77848d',s,t,d+side*8,d+side*10,5.8);
      if(mountain){
        const wall=d+side*10;
        strip(lit,'#9daaa8',s,t,wall,wall,-6,5.8);
        strip(lit,'#839799',s,t,wall+side*.15,wall+side*.15,-3.7,-2);
        if(i%4===0){
          const k=p(s,wall,-4),foot=[k[0],Math.min(-72,k[1]-36),k[2]];
          plans.tube(lit,'#7d918d',foot,k,2.8,3.7,7);
          plans.tube(lit,'#a0ad9f',p(s-13,wall,-6),p(s,wall,-18),1.15);
          plans.tube(lit,'#a0ad9f',p(s+13,wall,-6),p(s,wall,-18),1.15);
        }
      }else strip(lit,'#333d49',s,t,d+side*10,d+side*10,-35,5.8);
    }
    if(i%7<3) for(const f of [-.34,.34]) top(lit,'#9ea7a6',s,t,half*f-.6,half*f+.6,.19);
  }
  // Brushed rubber follows the actual racing line through each named turn.
  const grooveMap=tex(128,256,(g,w,h)=>{
    const data=g.createImageData(w,h);
    const grain=Array.from({length:w},()=>.4+.6*random());
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const j=(y*w+x)*4,f=Math.sin(Math.PI*x/w)**1.8*Math.sin(Math.PI*y/h)**.65;
      data.data.set([18,23,30,f*grain[x]*100],j);
    }
    g.putImageData(data,0,0);
  });
  const rubber=mat(T.MeshBasicMaterial,{map:grooveMap,transparent:true,depthWrite:false});
  for(const turn of track.corners){
    const center=(u)=>turn.d*(.19+.65*Math.cos((u-.51)*Math.PI*1.6));
    for(let i=0;i<18;i++){
      const a=i/18,b=(i+1)/18,ss=turn.s+(a-.51)*280,tt=turn.s+(b-.51)*280;
      plans.face(rubber,'#fff',p(ss,center(a)-19,.31),p(ss,center(a)+19,.31),p(tt,center(b)+19,.31),p(tt,center(b)-19,.31),[0,a,1,a,1,b,0,b]);
    }
  }
  for(let i=0;i<16;i++) for(let j=0;j<4;j++)
    top(neon,(i+j)%2?'#101621':'#f5f6eb',j*9-18,j*9-9,-half+i*track.width/16,-half+(i+1)*track.width/16,.59);
  for(let i=0;i<6;i++){
    const s=-44-i*34,d=(i%2?1:-1)*track.width*.21;
    top(lit,'#e3ddc3',s+19,s+20,d-14,d+14,.39);
    for(const side of [-1,1]) top(lit,'#e3ddc3',s+14,s+19,d+14*side,d+13*side,.39);
  }
  for(const pad of track.boostPads) {
    const {s,d,width:w,length:l}=pad;
    for(let j=0;j<16;j++)top(neon,'#17727c',s+l*(j/16-.5),s+l*((j+1)/16-.5),d-w/2,d+w/2,1.15);
    for(const side of [-1,1]) {
      for(let j=0;j<16;j++)top(neon,'#8afff1',s+l*(j/16-.5),s+l*((j+1)/16-.5),d+side*w/2,d+side*(w/2-1.1),1.35);
      for(let j=-1;j<2;j++){
        const k=s+j*20;
        plans.face(neon,'#80fff4',p(k-8,d+side*(w/2-4),1.85),p(k-2,d+side*(w/2-4),1.85),p(k+11,d,1.85),p(k+5,d,1.85));
      }
    }
  }
  if(!desert) {
    const shimmer=tex(128,256,(g,w,h)=>{
      g.clearRect(0,0,w,h);
      for(let i=0;i<2300;i++) {
        const x=(random()+random()+random())/3,y=(random()+random())/2;
        const alpha=(1-Math.min(1,Math.abs(x-.5)*2))*(1-Math.min(1,Math.abs(y-.5)*2))*.28;
        g.fillStyle='rgba(255,255,255,'+alpha+')';g.fillRect(x*w,y*h,1+random()*6,1+random()*5);
      }
    });
    const gloss=mat(T.MeshBasicMaterial,{map:shimmer,transparent:true,depthWrite:false,blending:T.AdditiveBlending,polygonOffset:true,polygonOffsetFactor:-2});
    for(let i=0;i<97;i++){
      const base=i*L/97,side=i%2?1:-1,d=(.12+random()*.71)*half*side,w=4+random()*15;
      const c=city?(i%3?'#83cbe8':'#ee7599'):(i%5?'#b0cbd0':'#ffd281');
      const h=.36;
      for(let j=0;j<4;j++){
        const s=base+15*j,t=s+15;
        top(gloss,c,s,t,d-w,d+w,h,h,[0,j/4,1,j/4,1,(j+1)/4,0,(j+1)/4]);
      }
    }
  }
  for(const puddle of track.puddles) if(!desert){
    let prev;
    for(let i=0;i<=18;i++) {
      const a=i*Math.PI/9,r=puddle.radius*(.9+.16*Math.sin(a*3));
      const v=p(puddle.s+Math.cos(a)*r,puddle.d+Math.sin(a)*r*.40,.49);
      if(i) plans.face(lit,city?'#52647b':'#728b95',p(puddle.s,puddle.d,.49),prev,v);
      prev=v;
    }
  }
  function beam(c,a,b,r,sides=5,m=lit){ plans.tube(m,c,a,b,r,r,sides); }
  const white='#eef5ef', steel='#40505f', accent=desert?'#ffbd4e':city?'#64ffef':'#ffbe58';
  const label=(text,gantry=false)=>{
    const map=tex(gantry?1024:192,gantry?128:144,(g,w,h)=>{
      g.fillStyle=gantry?'#172630':'#e6ebe2';g.fillRect(0,0,w,h);
      if(gantry) {
        for(const x of [6,w-150]) for(let row=0;row<4;row++) for(let col=0;col<5;col++){
          g.fillStyle=(row+col)%2?'#263741':'#e8f1e7'; g.fillRect(x+col*28,8+row*28,28,28);
        }
        g.fillStyle=accent;g.fillRect(157,8,7,h-16);g.fillRect(w-164,8,7,h-16);
      }else{g.fillStyle='#e23d32';g.fillRect(0,0,17,h);g.fillRect(0,h-9,w,9);}
      g.textAlign='center';g.textBaseline='middle';g.fillStyle=gantry?white:'#182631';
      g.font='italic 900 '+(gantry?85:88)+'px Arial';g.fillText(text,w*.5+(gantry?0:7),h*.53);
    });
    const material=mat(T.MeshBasicMaterial,{map});material.name='circuit-marking';
    return material;
  };
  function sign(m,s,d,w,h,base,reverse=false) {
    const a=d+(reverse?1:-1)*w/2,b=2*d-a;
    plans.face(m,white,p(s,a,base),p(s,b,base),p(s,b,base+h),p(s,a,base+h));
  }
  // Branch, stall paint and service shelter align with the physical drive-through lane.
  const pit=track.pitLane,mid=pit.d,pitStart=pit.start-L;
  for(let s=pitStart-16;s<pit.end+16;s+=8){
    top(lit,'#394451',s,s+8,half-.02,mid+28,.12);
    top(lit,'#6dbdc3',s,s+8,mid+pit.width/2,mid+pit.width/2+1.5,.35);
    if(s%32<12)top(neon,'#ffb845',s,s+5,half+1,half+2.5,.46);
  }
  function pitSign(text){
    const map=tex(768,144,(g,w,h)=>{
      g.fillStyle='#152533';g.fillRect(0,0,w,h);
      g.fillStyle='#ffc54b';g.fillRect(0,0,11,h);g.fillRect(0,h-7,w,7);
      g.fillStyle='#fff1c4';g.font='italic 900 67px Arial';g.textAlign='center';g.textBaseline='middle';g.fillText(text,w/2,h*.5);
    });
    return mat(T.MeshBasicMaterial,{map});
  }
  const crew=pitSign('PIT LANE · TIRE CREW');
  for(const s of [pitStart+7,-40]){
    for(const d of [mid-20,mid+22]){
      beam(steel,p(s,d,0),p(s,d,28),1.65);
      beam('#ffd14b',p(s-1.5,d,.5),p(s-1.5,d,28),.57,6,neon);
    }
    sign(crew,s-1.65,mid,49,9.4,23.5);
  }
  for(let j=0;j<4;j++){
    const s=pitStart+64+j*46;
    top(lit,'#596471',s,s+35,mid-10,mid+14,.30);
    for(const d of [mid-10,mid+13])top(neon,'#ffe59b',s,s+35,d,d+.82,.38);
    top(neon,'#ffe59b',s,s+1,mid-10,mid+14,.38);
    const outerD=mid+32,k=track.sampleAtS(s).angle;
    plans.box(lit,'#4b5962',...p(s,outerD+7,6),10,12,24,0,Math.PI/2-k);
    for(const off of [-10,10])beam('#93a2a4',p(s+off,outerD-9,.6),p(s+off,outerD-9,14.7),.51,6);
    for(let row=0;row<4;row++)plans.box(lit,'#82949a',...p(s,outerD+1.6,2.4+row*2.5),1.5,.32,17,0,Math.PI/2-k);
    for(const dz of [-6,6])beam('#18303e',p(s+dz,outerD-10,2),p(s+dz,outerD-10,5.3),2.6,12);
    plans.box(neon,j%2?'#e6a43c':'#58bbcd',...p(s,outerD,15),23,1,31,0,Math.PI/2-k);
    for(const n of [0,1])beam('#222930',p(s+13,outerD-10,n*2),p(s+13,outerD-10,n*2+2),3.7,10);
  }
  for(const turn of track.corners){
    const curb=Math.sign(turn.d)*(half+.8);
    for(const offset of [-8,0,8]){
      beam('#203541',p(turn.s+offset,curb,.2),p(turn.s+offset,curb,7.3),1.22,7);
      beam('#71ff85',p(turn.s+offset,curb,4),p(turn.s+offset,curb,7.7),1.3,7,neon);
    }
  }
  const gate=label('START / FINISH',true);
  // A driver's screen-right is +d while they approach the front face.
  // Thin illuminated scoring blade leaves a clear sightline to the racing line.
  const beamTop=city?85:77, blade=city?14:17;
  const gateD=city?-outer*.77:0,gateWidth=city?outer*.99:outer*1.61;
  sign(gate,-5,gateD,gateWidth,blade,beamTop-blade-1);
  sign(gate,5,gateD,gateWidth,blade,beamTop-blade-1,true);
  if(city) {
    // A cantilevered left-hand timing panel leaves the opening S visible through the bridge.
    for(const z of [-4,4])for(const y of [beamTop-blade-2,beamTop]){
      beam(steel,p(z,-outer*1.29,y),p(z,-outer*.27,y),1.0);
      beam('#70e3ef',p(z-1,-outer*1.26,y+.4),p(z-1,-outer*.28,y+.4),.37,5,neon);
    }
    for(let j=0;j<11;j++){
      const d=-outer+j*outer*2/11;
      beam(steel,p(-5,d,beamTop-4),p(-5,d+outer*2/11,beamTop),.61);
    }
  }
  for(const side of [-1,1]) {
    const d=side*(outer+9);
    for(const s of [-6,6]) {
      beam(steel,p(s,d,-6),p(s,d,beamTop),1.6);
      beam(accent,p(s,d-side*2.4,8),p(s,d-side*2.4,beamTop-3),.68,5,neon);
    }
    for(let j=0;j<6;j++) beam(steel,p(-6,d,j*beamTop/6),p(6,d,(j+1)*beamTop/6),.75);
  }
  for(const h of [beamTop-4,beamTop]) {
    for(const s of [-6,6]) beam(steel,p(s,-outer-10,h),p(s,outer+10,h),city?.78:1.3);
    for(let i=-4;i<4;i++) beam(steel,p(-6,i*outer/4,h),p(6,(i+1)*outer/4,h),1.2);
  }
  const gantryBar=p(-7.6,0,beamTop-blade-4.5), yaw=Math.PI/2-track.sampleAtS(0).angle;
  plans.box(lit,'#16212e',...gantryBar,46,5.2,3.4,0,yaw);
  const signals=[];
  for(let i=0;i<5;i++){
    const lamp=new T.Mesh(new T.SphereGeometry(2.05,8,6),new T.MeshBasicMaterial());
    lamp.position.fromArray(p(-10.1,(i-2)*8.6,beamTop-blade-4.45)); root.add(lamp);signals.push(lamp);
  }
  const sign100=label('100'), sign50=label('50');
  for(const pivot of [...track.corners.map(t=>t.s),...(mountain?[track.rampS]:[])]){
    for(const [n,material] of [[100,sign100],[50,sign50]]){
      const s=pivot-n,d=mountain?half+28:outer+12;
      for(const side of [-1,1]){
        if(side===1 && (s>L-330||s<70))continue;
        beam(steel,p(s,side*d,0),p(s,side*d,23),1.25);
        sign(material,s-2.5,side*d,16,11.5,18);
      }
    }
  }
  for(let i=0;i<Math.floor(L/(city?270:420));i++){
    const s=i*(city?270:420)+32,side=i%2?-1:1,d=side*(outer+16);
    beam(steel,p(s,d,-5),p(s,d,city?66:27),1.4);
    if(city){
      beam(steel,p(s,d,65),p(s,d-side*15,68),1);
      beam('#f0fbff',p(s-4,d-side*15,68),p(s+4,d-side*15,68),1.65,6,neon);
    }else beam('#ffbd57',p(s,d,23),p(s,d,27),2.2,6,neon);
  }
  addLandscape({root,plans,track,p,lit,neon,mat,tex,random,city,desert,mountain,beam});
  root.add(plans.build());
  function update(engine) {
    const count=engine.phase==='countdown'?(engine.startLights?.lights??engine.getHudSnapshot().launchLights):5;
    for(let i=0;i<5;i++) signals[i].material.color.set(i<count?(engine.phase==='countdown'?0xff3f27:0x4ef9a6):0x402d36);
    const night=engine.weather==='night',rain=engine.weather==='rain';
    sun.intensity=desert?night?1.18:2.05:rain?1.25:1.65;
    hemi.intensity=night?1.32:1.56;
  }
  function dispose() {
    scene.remove(root);
    root.traverse(o=>o.geometry?.dispose());
    for(const m of [...materials,...signals.map(s=>s.material)])m.dispose();
    for(const t of textures)t.dispose();
  }
  return {update,dispose};
}
