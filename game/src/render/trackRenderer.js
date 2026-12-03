import { createRng } from '../core/rng.js';
import { getGridSlot } from '../sim/startGridLaunch.js';
import { drawSceneryLandmarks, lightPool } from './sceneryLandmarks.js';

export function detectCorners(track) {
  const pts=track.points, size=pts.length;
  const sharpness=i=>Math.abs(pts[(i+size)%size].curvature);
  const peaks=pts.filter((p,i)=>sharpness(i)>.002 && sharpness(i)>=sharpness(i-1) && sharpness(i)>=sharpness(i+1));
  peaks.sort((a,b)=>Math.abs(b.curvature)-Math.abs(a.curvature));
  const bends=[];
  for(const p of peaks) {
    if(bends.every(q=>Math.min(Math.abs(p.s-q.s),track.totalLength-Math.abs(p.s-q.s))>240)) bends.push(p);
  }
  return bends.sort((a,b)=>a.s-b.s);
}

function stroke(c, color, width) {
  c.strokeStyle=color;
  c.lineWidth=width;
  c.stroke();
}

function ribbon(c, track, offset, width, color, from=0, to=track.totalLength) {
  const steps=Math.ceil((to-from)/track.ds);
  c.beginPath();
  for(let i=0;i<=steps;i++) {
    const p=track.sampleAtS(from+(to-from)*i/steps,offset);
    if(i) c.lineTo(p.x,p.y);
    else c.moveTo(p.x,p.y);
  }
  if(to-from>=track.totalLength) c.closePath();
  stroke(c,color,width);
}

function atTrack(c, track, s, d, paint) {
  const p=track.sampleAtS(s,d);
  c.save();
  c.translate(p.x,p.y);
  c.rotate(p.angle);
  paint(p);
  c.restore();
}

function paintRoad(c,t) {
  const half=t.width/2, pal=t.palette, city=pal.scenery==='city';
  const desert=pal.scenery==='desert', rng=createRng(t.id);
  c.lineJoin='round';
  ribbon(c,t,0,t.width+47,desert?'#996949':'#111d30');
  ribbon(c,t,0,t.width+37,desert?'#b7825d':'#455265');
  ribbon(c,t,0,t.width+30,desert?'#b68a62':'#263744');
  const coat=c.createLinearGradient(0,0,1700,1800);
  coat.addColorStop(0,pal.road);
  coat.addColorStop(1,city?'#384257':desert?'#996548':'#3d525b');
  ribbon(c,t,0,t.width,coat);
  for(let i=0;i<11500;i++){
    const p=t.sampleAtS(rng.next()*t.totalLength,rng.range(-half,half));
    c.fillStyle=i%2?'#ffeece10':'#070c1818';
    c.fillRect(p.x,p.y,rng.range(.8,2.7),rng.range(.6,1.4));
  }
  for(const side of [-1,1]) {
    ribbon(c,t,side*(half-3),2.3,desert?'#f0cc9e':'#c3ced1');
    ribbon(c,t,side*(half+8),2,city?'#689dba':'#929484');
  }
  c.setLineDash([21,27]);
  ribbon(c,t,0,2.3,desert?'#ddbc8d99':'#b1bcc267');
  c.setLineDash([]);
  for(let s=30;s<t.totalLength;s+=147) {
    const side=Math.floor(s/147)%2===0?1:-1;
    const p=t.sampleAtS(s,side*(half+23));
    lightPool(c,p.x,p.y,107,city?(side>0?'#be75ef66':'#67d1ff6e'):desert?'#ffc47425':'#ebb36d39');
    c.fillStyle=desert?'#583c36':'#243143';
    c.fillRect(p.x-5,p.y-3,11,9);
    c.fillStyle=city?'#aadff7':'#f8be78';
    c.fillRect(p.x-4,p.y-3,8,3);
    if(pal.scenery==='mountain') {
      const wet=t.sampleAtS(s+17,side*(half-24));
      lightPool(c,wet.x,wet.y,39,'#84c9d42e');
      for(let j=0;j<19;j++){
        const q=t.sampleAtS(s+j*2.2,side*(half-8-j*1.6));
        c.fillStyle=j%4?'#a1d4dc52':'#ffdfaaaa';
        c.fillRect(q.x-rng.next()*13,q.y,4+rng.next()*21,1.4);
      }
    }
  }
}

function paintCorner(c,t,corner) {
  const side=Math.sign(corner.curvature), half=t.width/2;
  const city=t.palette.scenery==='city';
  for(let n=0;n<14;n++){
    const s=corner.s-142+n*17;
    const near=t.sampleAtS(s,-side*(half+20));
    const far=t.sampleAtS(s-16,-side*(half+36));
    c.beginPath(); c.moveTo(near.x,near.y); c.lineTo(far.x,far.y);
    stroke(c,city?'#9768948c':'#ccc3a46e',5);
  }
  for(const off of [-6,6]){
    ribbon(c,t,side*half*.38+off,3.6,'#0c172421',corner.s-120,corner.s+98);
  }
  for(let n=-5;n<=5;n++){
    const from=corner.s+n*17;
    ribbon(c,t,side*(half+5),10,n%2?'#e4dfcf':city?'#ef5f8e':'#c75548',from,from+17);
  }
  const shoulder=-side*(half+15);
  ribbon(c,t,shoulder,7,'#18283a',corner.s-155,corner.s+126);
  c.save();
  if(city){c.shadowColor='#ac62ff';c.shadowBlur=8}
  ribbon(c,t,shoulder,3,city?'#e2a8ff':'#dca268',corner.s-155,corner.s+126);
  c.restore();
  for(let n=-4;n<=4;n++) {
    const p=t.sampleAtS(corner.s+n*30,shoulder);
    c.fillStyle=city?'#edccff':'#ffe7a2'; c.fillRect(p.x-2,p.y-2,4,4);
  }
  for(const [ahead,mark,color] of [[222,'100','#ffc370'],[121,'50','#f27c68']]){
    atTrack(c,t,corner.s-ahead,-side*(half+33),p=>{
      if(Math.cos(p.angle)<0)c.rotate(Math.PI);
      c.fillStyle='#1c2131'; c.fillRect(-18,-10,36,21);
      c.fillStyle=color; c.fillRect(-18,-10,4,21);
      c.fillStyle='#fcf1dc'; c.font='900 15px monospace'; c.textAlign='center';
      c.fillText(mark,2,6);
    });
  }
  for(let i=0;i<3;i++) {
    atTrack(c,t,corner.s-177+i*18,-side*half*.48,()=>{
      c.beginPath(); c.moveTo(-6,-13); c.lineTo(3,0); c.lineTo(-6,13);
      stroke(c,'#ffcc84ed',5);
    });
  }
}

function checker(c,x,y,rows,cols,w,h) {
  c.fillStyle='#101720'; c.fillRect(x,y,rows*w,cols*h);
  c.fillStyle='#fffcf0';
  for(let r=0;r<rows;r++) for(let j=0;j<cols;j++) {
    if((r+j)%2===0) c.fillRect(x+r*w,y+j*h,w+.2,h+.2);
  }
}

function paintFinish(c,t) {
  const half=t.width/2, size=t.width/12;
  for(let i=0;i<6;i++) {
    const {s,d}=getGridSlot(t,i);
    atTrack(c,t,s,d,()=>{
      c.beginPath(); c.moveTo(-16,-13); c.lineTo(19,-13); c.lineTo(19,13); c.lineTo(-16,13);
      stroke(c,'#e0e5e4c7',2.1);
      c.fillStyle='#d9dedc'; c.font='bold 10px monospace'; c.textAlign='right';
      c.fillText('P'+(i+1),-20,4);
    });
  }
  atTrack(c,t,0,0,()=>{
    checker(c,-size*1.5,-half,3,12,size,size);
    const lamp=t.palette.scenery==='city'?'#8deedb':'#ffdd8d';
    for(const side of [-1,1]) {
      c.save(); c.translate(0,side*(half+25));
      for (const foot of [-41,34]) {
        c.fillStyle='#33465b'; c.fillRect(foot,side>0?11:-32,9,21);
        c.fillStyle='#94b2bb'; c.fillRect(foot+1,side>0?11:-30,2,19);
        c.fillStyle='#263143'; c.fillRect(foot-3,side>0?29:-34,16,5);
      }
      c.fillStyle='#131b2c'; c.fillRect(-49,-15,101,37);
      c.fillStyle='#577084'; c.fillRect(-51,-18,102,32);
      c.fillStyle='#202f42'; c.fillRect(-48,-15,96,26);
      checker(c,-45,-12,3,3,6,6);
      c.fillStyle='#faf7e3'; c.textAlign='left'; c.font='italic 900 15px sans-serif';
      c.fillText('FINISH',-21,3,63);
      c.shadowColor=lamp; c.shadowBlur=10;
      c.fillStyle=lamp; c.fillRect(-48,10,96,3);
      c.restore();
    }
  });
}

export function createTrackRenderer(trackModel) {
  const base=document.createElement('canvas');
  const pad=530;
  base.width=2600+pad*2; base.height=1900+pad*2;
  const c=base.getContext('2d');
  c.translate(pad,pad);
  drawSceneryLandmarks(c,trackModel);
  paintRoad(c,trackModel);
  for(const corner of detectCorners(trackModel)) paintCorner(c,trackModel,corner);
  paintFinish(c,trackModel);
  function draw(ctx,weather) {
    ctx.drawImage(base,-pad,-pad);
    for(const p of trackModel.puddles) {
      if(p.rainOnly && weather!=='rain') continue;
      ctx.save(); ctx.translate(p.x,p.y); ctx.rotate(-.23);
      ctx.beginPath(); ctx.ellipse(0,0,p.radius,p.radius*.47,0,0,Math.PI*2);
      ctx.fillStyle='#8bc6cb4a'; ctx.fill();
      ctx.clip(); ctx.fillStyle='#c3e5e55e';
      for(let j=-3;j<4;j++) ctx.fillRect(-p.radius+Math.sin(j*4)*11,j*4,p.radius*(.6+Math.cos(j)*.45),1.25);
      ctx.restore();
    }
  }
  return {draw};
}
