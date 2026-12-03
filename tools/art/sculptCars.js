import * as T from '../../game/vendor/three.module.min.js';
import { batch } from './meshBatch3d.js';
import { getCarDef } from '../../game/src/data/cars.js';

const enamel = new T.MeshPhysicalMaterial({vertexColors:true,metalness:.38,roughness:.2,clearcoat:1,clearcoatRoughness:.07,envMapIntensity:1.15});
const satin = new T.MeshStandardMaterial({vertexColors:true,metalness:.32,roughness:.48});
const glazing = new T.MeshPhysicalMaterial({vertexColors:true,metalness:.15,roughness:.13,clearcoat:1,transparent:true,opacity:.57,depthWrite:false});
const disc = new T.MeshStandardMaterial({vertexColors:true,metalness:.67,roughness:.31});
disc.name='brake-disc';
const light = new T.MeshBasicMaterial({vertexColors:true});
const ghostSkin = new T.MeshBasicMaterial({color:0x39f5ff,transparent:true,opacity:.31,depthWrite:false});
const glass='#395d6f',carbon='#20272d',alloy='#bfced0',white='#e4eee9',tire='#15191d';
export function createCarMesh(id,{ghost=false}={}) {
  const car=getCarDef(id), paint=car.visual.primaryColor;
  const {box,tube,face,loft,ellipsoid,build}=batch();
  function hull(m,c,rings,offset=0) {
    // Cubic Hermite interpolation sculpts the shoulder and bonnet between design stations.
    const stations=[];
    for(let i=0;i<rings.length-1;i++){
      const a=rings[i],b=rings[i+1],p=rings[Math.max(0,i-1)],n=rings[Math.min(rings.length-1,i+2)];
      const dz=b[0]-a[0];
      for(let j=0;j<3;j++){
        const t=j/3;
        stations.push([a[0]+dz*t,...[1,2,3].map(k=>(2*t**3-3*t*t+1)*a[k]+(t**3-2*t*t+t)*dz*(b[k]-p[k])/(b[0]-p[0])+(-2*t**3+3*t*t)*b[k]+(t**3-t*t)*dz*(n[k]-a[k])/(n[0]-a[0]))]);
      }
    }
    stations.push(rings.at(-1));
    const contour=[[-.82,0],[.82,0],[.95,.09],[1,.27],[.995,.55],[.97,.76],[.90,.92],[.70,.985],[.31,1],[0,1.012],[-.31,1],[-.70,.985],[-.90,.92],[-.97,.76],[-.995,.55],[-1,.27],[-.95,.09]];
    loft(m,c,stations.map(([z,w,lo,hi])=>contour.map(([x,h])=>[x*w+offset,lo+(hi-lo)*h,z])));
  }
  function cockpit(w,lo,hi,tail,nose,roofColor) {
    const driverX=w*.30,y=lo+(hi-lo)*.50,z=(tail+nose)/2;
    box(satin,carbon,driverX,lo+1,z-1,4.2,3.7,4);
    ellipsoid(enamel,id==='vortex_x'?'#ffe352':'#ff8a3a',driverX,y,z+.8,1.75,1.8,1.75);
    ellipsoid(satin,'#151f31',driverX,y+.18,z+1.26,1.77,.57,1.43);
    hull(glazing,glass,[[tail,w,lo-.2,lo+.7],[tail+6,w*.78,lo,hi],[nose-6,w*.74,lo,hi-.45],[nose,w,lo-.2,lo+.5]]);
    for(let i=1;i<6;i++){
      const f=i/6, w0=w*(.83-.17*f);
      tube(satin,'#425362',[-w0,lo+.73+(hi-lo-.65)*f,tail+6*f],[w0,lo+.73+(hi-lo-.65)*f,tail+6*f],.085);
    }
    if(id!=='vortex_x')box(enamel,roofColor,0,hi+.10,(tail+nose)/2,w*1.14,.25,Math.max(1.2,nose-tail-13));
    for(const s of [-1,1]) tube(satin,carbon,[s*w*.8,lo,nose-7],[s*w*.73,hi,(nose+tail)/2],.38);
  }
  function wing(z,y,w,c=carbon) {
    for(const s of [-1,1]) {
      if(z>0)tube(satin,carbon,[s*2,5.1,z-5],[s*3,y+.1,z],.52);
      else {
        tube(satin,'#384954',[s*5,y-5,z+5],[s*5,y+1.1,z+2.6],.62);
        tube(satin,alloy,[s*5,y+1.1,z+2.6],[s*5,y+1.1,z+.3],.48);
      }
      box(satin,c,s*w/2,y,z,1,2.6,5.4,-.08);
    }
    box(enamel,c,0,y+.3,z,w,.85,4.2,-.11);
  }
  const truck=id==='dune_ranger', formula=id==='vortex_x', proto=id==='phantom_ev';
  const radius=truck?5.8:formula?4.4:4.0, axle=truck?11:formula?10.8:9.7;
  function wheel(s,z) {
    const x=s*axle, r=radius, w=truck?5.4:4;
    tube(satin,tire,[x-s*w/2,r,z],[x+s*w/2,r,z],r,r,24);
    const end=x+s*(w*.5+.04);
    tube(satin,'#56616b',[end-s*.2,r,z],[end,r,z],r*.78,r*.77,24);
    tube(satin,'#171c24',[end,r,z],[end+s*.04,r,z],r*.70,r*.70,24);
    tube(disc,'#687178',[end+s*.04,r,z],[end+s*.09,r,z],r*.61,r*.61,24);
    box(light,'#ed4a31',end+s*.12,r+.8,z-r*.49,.24,r*.46,.56);
    const spokes=truck?8:formula?11:7;
    for(let i=0;i<spokes;i++)for(const fork of [-1,1]){
      const a=i*Math.PI*2/spokes, tip=a+fork*.14;
      tube(satin,alloy,[end+s*.3,r+Math.sin(a)*r*.18,z+Math.cos(a)*r*.18],
        [end+s*.15,r+Math.sin(tip)*r*.74,z+Math.cos(tip)*r*.74],.16,.11,4);
    }
    tube(enamel,carbon,[end+s*.16,r,z],[end+s*.47,r,z],r*.19);
    if(truck) for(let i=0;i<13;i++) {
      const a=i*Math.PI*2/13;
      box(satin,'#25292d',x,r+Math.cos(a)*r,z+Math.sin(a)*r,w+.3,.55,1.05,a);
    }
  }
  for(const s of [-1,1]) for(const z of [-13,13]) wheel(s,z);
  if (formula) {
    hull(satin,carbon,[[-20,4,2,4],[-14,10,1,4],[7,9,1,3],[19,3,2,3]]);
    hull(enamel,paint,[[-18,3,3,8],[-9,3.7,3,12],[-4,4.4,3,9],[6,3.2,3,6],[20,1.4,3,4.8]]);
    for(const s of [-1,1]) {
      hull(enamel,paint,[[-13,1.5,3,6],[-4,3.5,3,8.5],[4,3.6,2,7],[7,2.4,3,6]],s*6);
      for(const z of [-13,13]) for(const h of [3,5]) tube(satin,carbon,[s*2,h,z-4],[s*10,h,z],.55);
    }
    cockpit(3.2,7.3,8.7,-7,7,carbon);
    tube(enamel,'#fb626c',[0,8,4],[0,10.8,1],.48);
    for(const s of [-1,1]) tube(enamel,carbon,[0,10.8,1],[s*3.8,10,-5],.55);
    wing(-19,10,20); wing(19,3,22,white);
    box(enamel,paint,0,4.1,19,21,.7,2.2);
    box(light,'#ff3528',0,5,-18.6,2.4,1.6,.6);
  } else if (truck) {
    hull(satin,carbon,[[-21,8,5,8],[-14,10,5,10],[13,10,5,10],[21,9,5,9]]);
    hull(enamel,paint,[[-20,9,8,11],[-13,10,8,13],[-6,10.4,8,12],[7,10.6,7,13],[18,10,8,12],[21,9,8,11]]);
    cockpit(8.8,11,19,-6,10,paint);
    box(satin,carbon,0,12.2,-13,14,.6,12);
    tube(satin,tire,[0,12.6,-13],[0,15.7,-13],5.3,5.3,16);
    tube(enamel,alloy,[0,15.6,-13],[0,15.9,-13],2.5);
    for(const s of [-1,1]) {
      tube(satin,alloy,[s*8,11,-18],[s*6,18,-3],.7);
      tube(satin,carbon,[s*10,6,21],[s*10,10,22],.8);
    }
    tube(satin,alloy,[-10,9,22],[10,9,22],.9);
    box(satin,carbon,0,19.8,4,16,1.4,2);
    for(let i=-3;i<4;i++) box(light,'#ffefd0',i*2.2,19.9,5.2,1.7,.95,.4);
    for(const s of [-1,1]) box(light,'#ff3326',s*8,10,-20.3,2.3,2.4,.5);
  } else if (proto) {
    hull(satin,carbon,[[-21,11,1,4],[-6,10.8,1,4],[13,11,1,3],[21,10,1,2]]);
    hull(enamel,paint,[[-21,8,3,7],[-10,9.4,3,9],[2,7.2,3,7],[15,2.2,2,4],[22,1.3,2,3.6]]);
    for(const s of [-1,1]) {
      hull(enamel,paint,[[-19,2.5,3,6.8],[-14,3.4,3,9.4],[-7,2.6,3,7],[6,2.7,2,5],[13,3.3,3,9],[20,2.7,2,5]],s*8.4);
      tube(light,'#76fff4',[s*10,5,19],[s*10,8,14],.6);
      box(satin,carbon,s*6,3.6,-21.2,6.2,3,.6);
    }
    cockpit(5.7,6.2,11.7,-11,11,carbon);
    hull(enamel,paint,[[-20,.5,7,10],[-12,.6,8,14],[-3,.6,8,12]]);
    wing(-20,8.5,22);
    box(light,'#ff417c',0,6,-21.4,16,1,.7);
  } else {
    const gt=id==='apex_gt', muscle=id==='iron_bull';
    const w=muscle?11.8:11.1;
    hull(satin,carbon,[[-21,w*.92,1.7,4],[-11,w+.6,1.6,4],[15,w+.6,1.6,4],[22,w*.96,1.7,3.2]]);
    hull(enamel,paint,[[-21,w*.89,3,gt?8:8.9],[-17,w,3,9.5],[-11,w+.5,3,10],[0,w-.7,3,8.6],
      [11,w+.25,3,9.1],[16,w+.45,3,8.7],[21,w*.87,3,gt?5.7:7.8]]);
    for (const s of [-1,1]) {
      box(satin,carbon,s*w,3.7,0,1.1,2.2,18);
      // Black side intakes behind the doors and small wing mirrors.
      box(satin,carbon,s*(w-.18),6.2,-7,.65,2.3,4.5,0,0,-s*.1);
      tube(satin,carbon,[s*8.2,10,4],[s*11.6,11,5],.36);
      box(enamel,paint,s*11.6,11.3,5,2.2,1.2,2.6);
    }
    cockpit(gt?9.3:9,8.7,gt?15.2:14.5,gt?-15:-13,gt?9:8,gt?paint:muscle?paint:carbon);
    if(gt) {
      wing(-18,14.6,26.7);
      for(const side of [-1,1]){
        hull(enamel,paint,[[-19.1,1.4,5.2,8.6],[-14,2.25,6.3,10.8],[-10,2.15,5.5,10.3],[-6,1.8,5.8,9]],9.25*side);
        hull(enamel,paint,[[7,1.7,6,9.5],[13,2.4,5.4,10.1],[17,2.35,4.5,9.3],[20.4,1.4,4.4,6.3]],9.2*side);
        box(enamel,white,side*11.6,15,-18.04,1.05,.28,4.15,-.11);
        box(enamel,paint,side*13.5,14.9,-18.1,.22,1.3,4.5,-.08);
        hull(enamel,white,[[-20.6,.81,8.19,8.4],[-17.2,.98,9.58,9.7],[-14.7,1.07,9.91,10.07]],side*2.25);
        tube(light,'#ff5f57',[side*9.6,7.7,-21.8],[side*10.7,8,-18.8],.45);
        for(let j=0;j<4;j++)box(satin,'#71838a',side*6.7,4.2+j*.47,-21.72,4.1,.13,.22);
      }
      box(satin,carbon,0,5.2,-21.6,5.5,2,.24);
      for(let j=-1;j<2;j++)box(enamel,white,j*.8,5.2,-21.77,.43,1.2,.14,0,0,-.47);
      for(const s of [-1,1]) {
        hull(enamel,white,[[9,1.2,8.85,9],[15,1.15,8.85,9],[20,.85,6.3,6.45]],s*2.4);
        box(enamel,white,s*2.2,15.58,-3,1.8,.23,9);
        box(satin,carbon,s*6.8,5.1,-21.05,5.2,2.2,1.2);
        tube(satin,alloy,[s*6.9,3.2,-20.9],[s*6.9,3.2,-22.1],1.05);
        tube(satin,'#12171c',[s*6.9,3.2,-22.1],[s*6.9,3.2,-22.24],.79);
      }
      box(satin,carbon,0,7.25,-21.2,20.5,2.1,.75);
      box(light,'#ff282c',0,7.7,-21.65,19.4,.82,.5);
      for(let i=-2;i<3;i++) box(satin,carbon,i*2.8,2.4,-19,.53,2.4,6,-.12);
    } else if(muscle) {
      box(enamel,alloy,0,10,13,5.2,3.1,6);
      for(const x of [-1.6,0,1.6]) tube(satin,carbon,[x,11.1,15.8],[x,11.1,16.5],.63);
      for(const s of [-1,1]) {
        tube(enamel,alloy,[s*11.8,3.4,-9],[s*11.8,3.4,8],.75);
        box(enamel,white,s*3.65,9.05,11,1.4,.27,13);
      }
      box(enamel,paint,0,9.35,-19.4,20,2.2,3,-.2);
    } else {
      for(let i=0;i<5;i++) box(satin,carbon,0,9.7+i*.92,-12.1+i*1.05,14.4-i*.55,.48,1.1,-.24);
      for(const s of [-1,1]) box(satin,carbon,s*7,9,16,4,2.3,3.7,.13);
      for(const x of [6.6,8.1]) tube(enamel,alloy,[x,3,-19],[x+.4,3.3,-22],.66);
    }
    for(const s of [-1,1]) {
      if(!gt) box(light,'#ff4041',s*6.7,6.7,-21.15,5.7,1.3,.7);
      box(light,'#e1ffff',s*7.5,gt?6.3:muscle?6.1:9.1,gt?19.9:muscle?21.2:18.05,4,.85,.65);
    }
    box(satin,carbon,0,5,21,10,2,.6);
  }
  // Exposed arch lips follow each wheel, independent of the main body shoulder.
  for(const side of [-1,1]) {
    if(!formula)for(const z of [-13,13]){
      const r=radius+.42,x=side*(axle+(truck?2.76:2.05));
      for(let i=0;i<12;i++){
        const arc=k=>{const a=(k/12*1.12-.06)*Math.PI;return [x,radius+Math.sin(a)*r,z+Math.cos(a)*r];};
        tube(enamel,truck?carbon:paint,arc(i),arc(i+1),truck?.59:.41,truck?.59:.41,6);
      }
    }
    const x=side*(formula?8:truck?8.3:8.7),y=formula?3.75:truck?10.1:6.45;
    tube(light,'#ddffff',[x-side*1.9,y,20.75],[x+side*.8,y+.17,20.6],.31,.36);
    tube(light,'#8bf8ff',[x+side*.8,y+.17,20.6],[x+side*1.6,y+.58,18.8],.36,.32);
    box(satin,carbon,side*(formula?8.0:10.5),truck?6.4:2.3,17,2.3,.58,7.3,-.10);
  }
  const rearY=truck?10:formula?5.3:6.6;
  box(satin,carbon,0,rearY,-21.32,formula?7:18.3,1.3,.45);
  box(light,'#ff303c',0,rearY+.12,-21.65,formula?6.3:17.8,.53,.24);
  for(const x of [-7,-3.5,0,3.5,7])box(satin,carbon,x,truck?5:2.2,-19.2,.34,1.7,5.6,-.16);
  // Painted race numbers retain crisp edges on the playable meshes and the showroom sheet.
  const decalCanvas=document.createElement('canvas');decalCanvas.width=192;decalCanvas.height=144;
  const ctx=decalCanvas.getContext('2d'),number={apex_gt:'07',vortex_x:'22',drift_86:'86',dune_ranger:'41',phantom_ev:'19',iron_bull:'55'}[id];
  ctx.fillStyle='#e6eee9';ctx.fillRect(0,0,192,144);
  ctx.fillStyle='#162835';ctx.fillRect(0,0,192,29);
  ctx.fillStyle='#e1eee9';ctx.textAlign='center';ctx.font='bold 20px Arial';ctx.fillText('H O R I Z O N',96,22);
  ctx.fillStyle='#122531';ctx.font='italic 900 110px Arial';ctx.fillText(number,93,126);
  ctx.fillStyle=paint;ctx.fillRect(2,138,188,6);
  const map=new T.CanvasTexture(decalCanvas);map.colorSpace=T.SRGBColorSpace;
  const decal=new T.MeshStandardMaterial({map,metalness:.12,roughness:.21,vertexColors:true,side:T.DoubleSide});
  const ly=truck?10.3:formula?6.2:proto?5.6:6.3,lx=truck?10.5:formula?9.85:proto?10.62:id==='iron_bull'?11.4:10.74;
  for(const side of [-1,1]){
    const xx=side*lx,at=(u,y)=>[xx+side*(.28-(y-ly)*.09),y,u*side];
    face(decal,'#ffffff',at(2.7,ly-1.58),at(-2.7,ly-1.58),at(-2.7,ly+1.58),at(2.7,ly+1.58));
    if(!formula && !truck){
      face(enamel,id==='phantom_ev'?'#28cdbb':'#223447',at(7.8,ly-1.95),at(5.1,ly-1.95),at(-5.4,ly+.2),at(-5.2,ly+.61));
      tube(satin,'#53616b',[side*6.5,3.65,-21.6],[side*6.5,3.65,-22.5],.83,.97,12);
      tube(satin,'#10191e',[side*6.5,3.65,-22.5],[side*6.5,3.65,-22.62],.73,.73,12);
    }
    if(id!=='apex_gt'){
      const rear=truck?8.6:formula?4.8:5.25;
      box(satin,'#17232b',side*6.4,rear,-21.33,4.9,1.2,.22);
      for(let i=0;i<5;i++)box(satin,'#6d7a80',side*(4.4+.9*i),rear,-21.45,.20,1.1,.17,0,0,side*.31);
    }
  }
  const roofHeight=truck?19.38:proto?12.05:id==='apex_gt'?15.77:15.0;
  if(!formula){
    const w=truck?4.2:2.83,z=truck?1:proto?-.35:-4.5,length=truck?5.5:4.59;
    face(decal,'#fff',[w,roofHeight,z-length/2],[-w,roofHeight,z-length/2],[-w,roofHeight,z+length/2],[w,roofHeight,z+length/2]);
  }else{
    face(decal,'#fff',[1.55,5.05,13],[-1.55,5.05,13],[-1.3,4.82,16.4],[1.3,4.82,16.4]);
  }
  if(!formula && !truck && !proto){
    // The inset rear deck folds up against the tail lamp and down over the rear diffuser.
    const rearWidth=id==='iron_bull'?10.35:9.7;
    for(const side of [-1,1]){
      tube(light,'#ff4955',[side*rearWidth,6.79,-21.47],[side*(rearWidth+1.06),7.09,-19.32],.24,.33,7);
      tube(satin,'#283442',[side*(rearWidth+.3),4.25,-20.25],[side*(rearWidth+.4),4.6,-15.7],.28);
    }
  }
  const root=build();
  if(ghost) for(const part of root.children) part.material=ghostSkin;
  return root;
}
