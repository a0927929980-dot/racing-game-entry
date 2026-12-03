import { writeFile } from 'node:fs/promises';
import { openChrome } from '../../tests/offlineChrome.mjs';

function paint() {
  const canvas=document.createElement('canvas');canvas.width=1536;canvas.height=128;
  const ctx=canvas.getContext('2d');
  function cell(index,draw) {
    ctx.save();ctx.translate(index*128+64,64);draw();ctx.restore();
  }
  function shape(points,fill,outline) {
    ctx.beginPath();for(const [x,y] of points)ctx.lineTo(x,y);ctx.closePath();
    ctx.fillStyle=fill;ctx.fill();if(outline){ctx.strokeStyle=outline;ctx.lineWidth=3;ctx.stroke();}
  }
  function ellipse(x,y,rx,ry,fill,outline) {
    ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);ctx.fillStyle=fill;ctx.fill();
    if(outline){ctx.strokeStyle=outline;ctx.lineWidth=3;ctx.stroke();}
  }
  cell(0,()=>{shape([[0,-49],[45,-19],[45,25],[0,50],[-45,25],[-45,-19]],'#08435a','#8bfff7');
    shape([[-45,-19],[0,-44],[45,-19],[0,8]],'#158198','#3fc4cc');ctx.font='bold 48px system-ui';ctx.fillStyle='white';ctx.fillText('?',-13,30);});
  cell(1,()=>{shape([[-50,-17],[-33,3],[-10,13],[20,9],[42,-10],[36,-30],[49,-37],[53,-12],[36,19],[10,34],[-17,34],[-42,18]],'#ffd345','#76470a');});
  cell(2,()=>{ellipse(0,0,53,29,'#241a32','#9b5793');ellipse(-19,-6,22,5,'#7557a3');});
  cell(3,()=>{shape([[-54,-14],[9,-12],[30,-5],[50,0],[30,6],[9,12],[-54,14],[-34,0]],'#ff6d2c');
    shape([[-31,-7],[25,-5],[50,0],[23,5],[-31,7]],'#fff5b9');});
  cell(4,()=>{const g=ctx.createRadialGradient(-8,-14,2,0,0,54);g.addColorStop(0,'#72eaff30');g.addColorStop(.75,'#44aaff0b');g.addColorStop(1,'#4af3ffb0');ellipse(0,0,54,54,g,'#88ffff');});
  cell(5,()=>{const g=ctx.createLinearGradient(-62,0,62,0);g.addColorStop(0,'#ffffddbb');g.addColorStop(1,'#fffac900');
    for(const y of [-19,19])shape([[-63,y-4],[-63,y+4],[62,y+27],[62,y-27]],g);});
  cell(6,()=>{for(const y of [-29,29]){
    shape([[50,y-13],[50,y+13],[-60,y]],'#29c9ff');shape([[42,y-5],[42,y+5],[-26,y]],'#e6ffff');}});
  cell(7,()=>{for(const x of [-37,0,37])shape([[x-12,-32],[x+14,0],[x-12,32],[x-22,32],[x+2,0],[x-22,-32]],'#57fff4','#227482');});
  cell(8,()=>{ellipse(0,0,58,49,'#a6cfe66c');ellipse(-12,-21,30,3,'#e3f6ff91');});
  cell(9,()=>{ctx.fillStyle='#0b1119b2';ctx.fillRect(-59,-49,118,12);ctx.fillRect(-59,37,118,12);});
  cell(10,()=>{const g=ctx.createRadialGradient(0,0,42,0,0,59);g.addColorStop(0,'#62cdff00');g.addColorStop(.8,'#6cf0ffb0');g.addColorStop(1,'#68caff10');ellipse(0,0,59,59,g);});
  cell(11,()=>{ctx.lineWidth=1.4;ctx.strokeStyle='#b8e6ff55';ctx.beginPath();
    for(let i=0;i<11;i++){const x=(i*71)%116-48,y=(i*41)%99-56;ctx.moveTo(x,y);ctx.lineTo(x-9,y+18);}ctx.stroke();});
  return canvas.toDataURL('image/webp',.96).split(',')[1];
}
const page=await openChrome();
try{
  const bytes=await page.evaluate('('+paint+')()');
  await writeFile(new URL('../../game/art/tactical-fx.webp',import.meta.url),Buffer.from(bytes,'base64'));
}finally{await page.close();}
