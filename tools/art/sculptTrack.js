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
    const data=g.createImageData(w,h), base=desert?[105,83,76]:city?[60,67,84]:[65,80,85];
    for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
      const i=(y*w+x)*4, line=(x%89<20?-2:0)+(x%151<33?2:0), v=(random()-.5)*19+line;
      for(let k=0;k<3;k++) data.data[i+k]=base[k]+v;
      data.data[i+3]=255;
    }
    g.putImageData(data,0,0);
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
      const d=side*outer;
      top(lit,(i%4<2)?'#f2e7d8':city?'#e44769':desert?'#c95630':'#c85844',s,t,half*side,d,.28);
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
  for(let i=0;i<14;i++) for(let j=0;j<3;j++)
    top(neon,(i+j)%2?'#27323a':'#e5eee8',j*4-6,j*4-2,-half+i*track.width/14,-half+(i+1)*track.width/14,.55);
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
  const gate=label('START / FINISH',true);
  // A driver's screen-right is +d while they approach the front face.
  sign(gate,-6,0,2*(outer+7),27,47);sign(gate,6,0,2*(outer+7),27,47,true);
  for(const side of [-1,1]) {
    const d=side*(outer+9);
    for(const s of [-6,6]) {
      beam(steel,p(s,d,-6),p(s,d,75),2.5);
      beam(accent,p(s,d-side*2.4,8),p(s,d-side*2.4,68),.68,5,neon);
    }
    for(let j=0;j<5;j++) beam(steel,p(-6,d,j*13),p(6,d,j*13+13),1.2);
  }
  for(const h of [46,74]) {
    for(const s of [-6,6]) beam(steel,p(s,-outer-10,h),p(s,outer+10,h),1.3);
    for(let i=-4;i<4;i++) beam(steel,p(-6,i*outer/4,h),p(6,(i+1)*outer/4,h),1.2);
  }
  const gantryBar=p(-7.6,0,43.4), yaw=Math.PI/2-track.sampleAtS(0).angle;
  plans.box(lit,'#16212e',...gantryBar,48,7,4,0,yaw);
  const signals=[];
  for(let i=0;i<5;i++){
    const lamp=new T.Mesh(new T.SphereGeometry(2.05,8,6),new T.MeshBasicMaterial());
    lamp.position.fromArray(p(-10.1,(i-2)*8.6,43.45)); root.add(lamp);signals.push(lamp);
  }
  const sign100=label('100'), sign50=label('50');
  for(const pivot of [0,.21*L,track.rampS,.73*L]){
    for(const [n,material] of [[100,sign100],[50,sign50]]){
      const s=pivot-n*1.85,d=mountain?half+6:outer+14;
      for(const side of [-1,1]){
        beam(steel,p(s,side*d,0),p(s,side*d,23),1.5);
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
