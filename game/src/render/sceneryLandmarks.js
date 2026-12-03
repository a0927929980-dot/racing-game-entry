import { createRng } from '../core/rng.js';

function block(c, color, x, y, w, h) {
  c.fillStyle = color;
  c.fillRect(x, y, w, h);
}

function shape(c, color, points) {
  c.fillStyle = color;
  c.beginPath();
  points.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y));
  c.closePath();
  c.fill();
}

function ring(c, x, y, radius, color, width) {
  c.beginPath();
  c.arc(x, y, radius, 0, Math.PI * 2);
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke();
}

export function lightPool(c, x, y, radius, color) {
  const glow = c.createRadialGradient(x, y, 0, x, y, radius);
  glow.addColorStop(0, color);
  glow.addColorStop(1, 'transparent');
  block(c, glow, x - radius, y - radius, radius * 2, radius * 2);
}

function rooftop(c, x, y, w, h, rng) {
  c.save();
  c.translate(x, y);
  const depth = rng.int(17, 34);
  const trim = rng.pick(['#c187ff', '#5ddeea', '#ff8ca9', '#7f9dff']);
  block(c, '#080e22', 13, 17, w, h + depth);
  shape(c, '#233452', [[w,0],[w+8,depth],[w+8,h+depth],[w,h]]);
  shape(c, '#192641', [[0,h],[w,h],[w+8,h+depth],[8,h+depth]]);
  for (let j = 6; j < depth - 1; j += 7) {
    for (let i = 6; i < w - 6; i += 11) {
      block(c, rng.pick(['#4988ac','#384461','#b68258','#535580']), i + j * .27, h + j, 6, 3);
    }
  }
  block(c, trim, 0, 0, w, h);
  block(c, '#293751', 2, 2, w - 4, h - 4);
  block(c, '#45516b', 7, 7, w - 14, h - 14);
  block(c, '#303b52', 9, 9, w - 18, h - 18);
  for (let i = 23; i < w - 12; i += 23) block(c, '#343f57', i, 10, 1, h - 20);
  if (w > 112 && rng.chance(.18)) {
    const cx = w * .53, cy = h * .49, r = Math.min(w,h) * .29;
    ring(c, cx, cy, r, '#8d9cb2', 2);
    ring(c, cx, cy, r + 6, '#515f77', 1);
    c.fillStyle = '#a8b7c8';
    c.font = 'bold ' + Math.round(r * 1.14) + 'px sans-serif';
    c.textAlign = 'center';
    c.fillText('H', cx, cy + r * .39);
  } else if(rng.chance(.52)) {
    for (let i = 16; i < w - 24; i += 28) {
      block(c, '#151f36', i+3, 20, 23, 25);
      block(c, '#596479', i, 16, 23, 24);
      for (let j = 3; j < 20; j += 4) block(c, '#2b354e', i+3, 16+j, 16, 2);
    }
    for (let j = h * .67; j < h - 11; j += 6) block(c, '#59617b', 17, j, w * .35, 2);
  } else {
    const ww=w*.58, hh=h*.55;
    block(c,'#1b2942',16,23,ww+6,hh+7);
    block(c,'#53657b',14,16,ww,hh);
    block(c,'#34485d',17,19,ww-6,hh-6);
    for(let j=0;j<2;j++) {
      const cx=24+ww*j*.5+5, cy=15+hh*.55;
      ring(c,cx,cy,8,'#192a3a',4);
      for(let k=0;k<3;k++) {
        const a=k*Math.PI*2/3;
        shape(c,'#78909d',[[cx,cy],[cx+7*Math.cos(a),cy+7*Math.sin(a)],[cx+4*Math.cos(a+.8),cy+4*Math.sin(a+.8)]]);
      }
    }
    block(c,'#8e91a4',w-17,h-39,2,27);
    block(c,trim,w-18,h-42,4,3);
  }
  block(c, trim, 3, h - 3, w * .65, 3);
  lightPool(c,w*.24,h,49,trim+'4f');
  block(c,'#e8f8ff',5,h-3,w*.29,1);
  c.restore();
}

function pine(c, x, y, r) {
  c.save();
  c.translate(x,y);
  c.scale(r,r);
  shape(c,'#1b4046',[[-.9,.59],[.15,.45],[1.8,1.11],[1.2,1.18]]);
  shape(c,'#0d2e33',[[0,-1.8],[1,.4],[.8,.8],[1.5,1.2],[.2,1.05],[-.6,.5]]);
  for (let n = 0; n < 3; n++) {
    const w=1-n*.24, base=.6-n*.54, top=base-w*1.8;
    shape(c,'#194b48',[[-w,base],[-.15,top],[w*.84,base+.12],[0,base+.35]]);
    shape(c,'#356760',[[-w,base],[-.15,top],[-.16,base+.12]]);
    shape(c,'#43796a',[[-w*.79,base-.15],[-.15,top],[-w*.49,base-.34]]);
  }
  c.restore();
}

function shrine(c,x,y) {
  c.save();
  c.translate(x,y);
  block(c,'#132c37',-44,-18,94,65);
  block(c,'#615f59',-43,16,85,17);
  for(let i=0;i<4;i++) block(c,i%2?'#728183':'#58686d',-27-i,32+i*3,54+i*2,3);
  block(c,'#694c41',-21,-13,42,28);
  block(c,'#d48e62',-14,-10,10,19);
  block(c,'#353e43',3,-10,11,25);
  for(const dx of [-29,25]) block(c,'#c56b51',dx,-22,6,45);
  for(const dy of [-33,-54]) {
    shape(c,'#db9a66',[[-48,dy+18],[-29,dy+11],[-8,dy-3],[12,dy-3],[31,dy+12],[48,dy+16],[43,dy+22],[-43,dy+22]]);
    shape(c,'#233b42',[[-49,dy+14],[-27,dy+6],[-8,dy-7],[13,dy-7],[32,dy+8],[50,dy+13],[43,dy+18],[-42,dy+18]]);
  }
  for(const dx of [-31,26]) {
    lightPool(c,dx,7,20,'#ed9f5c75');
    block(c,'#ffbd77',dx-3,1,7,9);
  }
  c.restore();
}

function mesa(c,x,y,r,rng) {
  const rim = Array.from({length:12},(_,i)=>{
    const theta = i * Math.PI / 6, rr = rng.range(.8,1.12)*r;
    return [Math.cos(theta)*rr, Math.sin(theta)*rr*.6];
  });
  for(const [scale,dy,color] of [[1.18,16,'#a95e44'],[1.06,10,'#bf6746'],[1,0,'#833f38'],[.95,-6,'#b65b40'],[.9,-12,'#e59a64'],[.7,-13,'#eaaa72']]) {
    shape(c,color,rim.map(([a,b])=>[x+a*scale,y+b*scale+dy]));
  }
}

function terrain(c,t,rng) {
  const city = t.palette.scenery === 'city', desert = t.palette.scenery === 'desert';
  block(c,city ? '#151d34' : desert ? '#e2a570' : '#294b50',-540,-540,3680,2980);
  if(city) {
    for(let y=-580;y<2460;y+=144) for(let x=-600;x<3140;x+=175) {
      const w=rng.int(90,151),h=rng.int(63,99),xx=x+rng.int(0,32),yy=y+rng.int(0,19);
      block(c,'#232c41',x-6,y-8,172,138);
      for(let k=13;k<135;k+=26) block(c,'#293347',x-5,y-8+k,169,1);
      const close=t.points.some(p=>Math.abs(p.x-xx-w/2)<w*.52+91 && Math.abs(p.y-yy-h/2)<h*.56+106);
      if(!close) rooftop(c,xx,yy,w,h,rng);
    }
    c.save();
    c.rotate(-.27);
    for (const y of [570,1750]) {
      block(c,'#080f26',-600,y,3800,58);
      block(c,'#596a81',-600,y-7,3800,42);
      block(c,'#263551',-600,y-4,3800,36);
      block(c,'#7a77bf',-600,y+31,3800,2);
      for(let x=-500;x<3000;x+=34) block(c,'#69809d',x,y+13,14,1);
    }
    c.restore();
    return;
  }
  const terraces=desert ? ['#d48c5c','#d89564','#e3a16e'] : ['#28474d','#305459','#395f60'];
  for(let j=-6;j<22;j++) {
    for(let i=0;i<3;i++) {
      const p=[];
      for(let x=-580;x<=3190;x+=45) p.push([x, j*125+i*7+26*Math.sin(x/195+j*.87)+56*Math.sin(x/380+j*.6)]);
      shape(c,terraces[i],[...p,[3190,2450],[-580,2450]]);
    }
  }
  if(!desert) {
    const river=[];
    for(let x=-40;x<2700;x+=38) river.push([x,700+120*Math.sin(x/250)+x*.065]);
    for(const [dy,color] of [[38,'#63939a'],[34,'#3e8798'],[22,'#5ba6b0']]) {
      shape(c,color,[...river,...river.map(([x,y])=>[x,y+dy]).reverse()]);
    }
    for(const [x,y] of river) {
      for(let j=0;j<3;j++) block(c,'#a0d0ca',x+rng.int(0,24),y+6+j*7,rng.range(5,20),1.4);
    }
  }
  for(let i=0;i<(desert ? 330 : 1910);i++) {
    const x=rng.range(-510,3100), y=rng.range(-530,2420);
    if(!desert) {
      const r=rng.range(8,26);
      if(i%13===0){
        shape(c,'#213943',[[x-r*2,y],[x-r,y-r*.8],[x+r*.8,y-r],[x+r*2,y],[x+r,y+r*.5]]);
        shape(c,'#526a6c',[[x-r*2,y],[x-r,y-r*.8],[x+r*.8,y-r],[x,y-r*.2]]);
      } else pine(c,x,y,r);
    } else if(i%4===0) {
      mesa(c,x,y,rng.range(24,95),rng);
    } else {
      const h=rng.int(13,31);
      block(c,'#52725a',x,y-h,5,h);
      for (const side of [-1,1]) {
        const armY = y-h*(side===1 ? .63 : .36);
        block(c,'#52725a',x+side*7,armY-6,4,9);
        block(c,'#52725a',Math.min(x,x+side*7),armY,11,3);
      }
    }
  }
  for(let i=0;i<2700;i++) {
    const x=rng.range(-500,3100),y=rng.range(-500,2400),r=rng.range(1,4);
    shape(c,desert?'#b4775499':'#7a979173',[[x-r,y],[x+1,y-r*.55],[x+2*r,y],[x+r,y+r*.5]]);
  }
  if(desert) {
    for (const [x,y] of [[830,1310],[1830,1070],[1100,480]]) {
      for(let j=0;j<6;j++) {
        c.beginPath();
        c.arc(x+j*11,y+j*4,45-j*3,Math.PI,Math.PI*1.97);
        c.lineWidth=8-j*.6; c.strokeStyle='#f4c392'; c.stroke();
      }
    }
  } else {
    for(const [x,y] of [[1630,761],[2110,800],[527,1230],[1060,305],[450,462]]) shrine(c,x,y);
  }
}

function grandstand(c,x,y,angle,width,desert,rng) {
  c.save(); c.translate(x,y); c.rotate(angle);
  block(c,'#101a28',-width/2+7,-28,width,78);
  block(c,desert ? '#ab7554':'#485571',-width/2,-40,width,81);
  for(let row=0;row<5;row++){
    const yy=-32+row*13;
    block(c,desert ? '#775142':'#283549',-width/2+3,yy+3,width-6,7);
    for(let xx=-width/2+8;xx<width/2-4;xx+=7){
      if (Math.abs(xx)%71<10 || rng.chance(.12)) continue;
      block(c,rng.pick(['#b6c4c6','#787f9c','#dd9679','#6ba4b4','#c96581']),xx,yy,3.8,5);
    }
  }
  block(c,'#a1b9c8',-width/2,35,width,2);
  lightPool(c,-width*.32,31,81,desert?'#ffc58744':'#8e82ff5c');
  for(let i=-width/2+12;i<width/2;i+=48) {
    block(c,'#627588',i,-52,2,22);
    shape(c,desert?'#f7b879':'#ca7c99',[[i+1,-51],[i+17,-49],[i+1,-43]]);
  }
  c.restore();
}

export function drawSceneryLandmarks(c,t) {
  const rng=createRng(t.id), biome=t.palette.scenery;
  terrain(c,t,rng);
  const pose=t.sampleAtS(-45,-t.width/2-116);
  grandstand(c,pose.x,pose.y,pose.angle,322,biome==='desert',rng);
  const second=t.sampleAtS(-175,t.width/2+80);
  grandstand(c,second.x,second.y,second.angle,246,biome==='desert',rng);
  c.save(); c.translate(pose.x,pose.y); c.rotate(pose.angle); c.translate(0,82);
  block(c,'#0b1828',-142,-81,284,64);
  block(c,'#334966',-145,-83,290,3);
  const ink=biome==='city'?'#ff8dad':biome==='desert'?'#ffc589':'#90e4ce';
  block(c,ink,-141,-19,282,2);
  for (let j=0;j<3;j++) shape(c,ink,[[-129+j*9,-34],[-108+j*9,-68],[-101+j*9,-68],[-122+j*9,-34]]);
  c.fillStyle='#f2efe3';
  c.font='italic 900 27px sans-serif'; c.textAlign='left';
  c.fillText(t.nameEn.toUpperCase(),-87,-46,210);
  c.fillStyle=ink; c.font='bold 11px monospace';
  c.fillText(biome==='city'?'S T R E E T   C I R C U I T':biome==='desert'?'C A N Y O N   R A L L Y':'A L P I N E   C I R C U I T',-84,-29);
  c.restore();
}
