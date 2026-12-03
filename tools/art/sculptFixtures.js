import * as T from '../../game/vendor/three.module.min.js';
import { batch } from './meshBatch3d.js';

const solid=new T.MeshBasicMaterial({vertexColors:true});
function lamp(opacity){
  return new T.MeshBasicMaterial({vertexColors:true,transparent:true,opacity,side:T.DoubleSide,depthWrite:false,blending:T.AdditiveBlending});
}

export function createFixtures(){
  const models={};
  const dashboard=batch(), wheel=batch(), strip=batch(), exhaust=batch(), beams=batch();
  const charcoal='#222b32', steel='#64747d';
  dashboard.box(solid,'#141d25',0,-1.39,-2.69,5.8,.64,.63,-.15);
  dashboard.box(solid,charcoal,0,-1.09,-2.62,5.8,.07,.6,-.15);
  for(const sign of [-1,1]){
    dashboard.box(solid,'#10181f',sign*1.12,-.99,-2.4,.43,.095,.34,-.16);
    for(let i=-3;i<4;i++)dashboard.box(solid,steel,sign*1.12+i*.052,-.938,-2.39,.009,.012,.28,-.16);
  }
  for(const side of [-1,1])dashboard.tube(solid,'#384853',[side*.38,-1.08,-2.64],[side*.30,-.56,-2.55],.024,.022,6);
  dashboard.box(solid,'#101820',0,-.557,-2.55,.89,.099,.11,-.09);
  for(let i=0;i<9;i++){
    const material=solid.clone();material.name='shift-'+i;
    strip.box(material,i<4?'#51f399':i<7?'#ffb639':'#ff4355',(i-4)*.083,-.553,-2.46,.066,.035,.035);
  }
  // A flat-bottom GT rim with stitch marks, machined spokes and four thumb switches.
  const point=(a,r=.52)=>[Math.cos(a)*r,Math.max(-.365,Math.sin(a)*r),.01+Math.cos(a*2)*.018];
  for(let i=0;i<72;i++){
    const a=i*Math.PI/36,b=(i+1)*Math.PI/36;
    wheel.tube(solid,i===17||i===18?'#ffce38':Math.abs(Math.cos(a))>.83?'#34434a':'#222c32',point(a),point(b),.058,.058,9);
    if(i%2===0)wheel.tube(solid,'#7b6e5a',point(a,.472),point(a+.035,.472),.007,.007,5);
  }
  for(const side of [-1,1]){
    wheel.tube(solid,steel,[side*.1,-.07,.03],[side*.46,.085,.04],.048,.065,6);
    wheel.box(solid,'#242e33',side*.27,.01,.062,.17,.11,.04,0,0,side*.3);
    for(let i=0;i<2;i++)wheel.ellipsoid(solid,i?'#55aaa7':'#ce674f',side*(.238+.062*i),.016,.09,.018,.018,.012);
    wheel.tube(solid,'#677986',[side*.09,-.09,.02],[side*.22,-.355,.035],.044,.032,7);
  }
  wheel.ellipsoid(solid,'#343e42',0,0,.025,.157,.122,.062);
  wheel.tube(solid,'#e7c970',[-.06,-.035,.087],[.013,.048,.087],.012,.012,5);
  wheel.tube(solid,'#b79f67',[.018,.042,.087],[.062,-.032,.087],.009,.009,5);
  function flame(batch,mat,color,x,y,rings){
    batch.loft(mat,color,rings.map(([z,r])=>Array.from({length:12},(_,i)=>{
      const a=i*Math.PI/6;return [x+Math.cos(a)*r,y+Math.sin(a)*r,z];
    })));
  }
  const jet=lamp(.61),core=lamp(.90),shaft=lamp(.018);
  for(const x of [-6.5,6.5]){
    flame(exhaust,jet,'#009eff',x,3.8,[[-43,.16],[-33,2.15],[-27,1.65],[-22,3.05],[-20,2.34]]);
    for(const [z,l,r] of [[-22,9,1.6],[-31,7,1.20],[-38,5,.83]])
      flame(exhaust,core,'#a6ffff',x,3.8,[[z-l,.09],[z-l*.38,r],[z,.44]]);
    flame(beams,shaft,'#b4dfff',x,4.3,[[18,.1],[72,7.2]]);
  }
  const wake=batch();
  for(const side of [-1,1])for(let i=0;i<32;i++){
    const a=i/32,b=(i+1)/32;
    wake.face(solid,'#fff',[side,a,-1],[side,a,1],[side,b,1],[side,b,-1]);
  }
  const pickup=batch(),label=document.createElement('canvas');label.width=label.height=128;
  const ctx=label.getContext('2d'),back=ctx.createLinearGradient(0,0,128,128);
  back.addColorStop(0,'#2e778b');back.addColorStop(1,'#0b2c48');ctx.fillStyle=back;ctx.fillRect(0,0,128,128);
  ctx.fillStyle='#86e6eb';ctx.fillRect(0,0,128,7);ctx.fillRect(0,121,128,7);
  ctx.font='italic 900 93px Arial';ctx.fillStyle='#f2ffdf';ctx.textAlign='center';ctx.fillText('?',64,99);
  const skin=new T.CanvasTexture(label);skin.colorSpace=T.SRGBColorSpace;
  pickup.box(new T.MeshBasicMaterial({vertexColors:true,map:skin}),'#fff',0,0,0,11.5,11.5,11.5);
  for(const x of [-5.9,5.9])for(const y of [-5.9,5.9]){
    pickup.tube(solid,'#a3f7f2',[x,y,-5.9],[x,y,5.9],.49,.49,5);
    pickup.tube(solid,'#70cbd6',[x,-5.9,y],[x,5.9,y],.49,.49,5);
    pickup.tube(solid,'#9df8e8',[-5.9,x,y],[5.9,x,y],.49,.49,5);
  }
  const missile=batch(),metal=new T.MeshStandardMaterial({vertexColors:true,metalness:.57,roughness:.29});
  missile.tube(metal,'#cad4ca',[0,0,-7],[0,0,4],1.9,1.9,12);
  missile.tube(metal,'#e84b31',[0,0,4],[0,0,10],1.9,0,12);
  missile.tube(solid,'#f49c3f',[0,0,-7.3],[0,0,-5.8],2,2,12);
  for(let i=0;i<4;i++){
    const x=Math.cos(i*Math.PI/2),y=Math.sin(i*Math.PI/2);
    missile.face(solid,'#acbfc1',[x,y,-6],[x*4,y*4,-7.9],[x*3.7,y*3.7,-4],[x,y,.3]);
  }
  flame(missile,lamp(.90),'#ff8b31',0,0,[[-21,.12],[-13,1.6],[-7,1.48]]);
  for(const [id,model] of Object.entries({dashboard,wheel,strip,exhaust,beams,missile,pickup,wake}))models[id]=model.build();
  return models;
}
