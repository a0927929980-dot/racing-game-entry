import { TRACKS } from '../data/tracks.js';

let atlas;
export function circuitProjection(track) {
  const {minX,minY,maxX,maxY}=track.bounds;
  const scale=Math.min(276/(maxX-minX),143/(maxY-minY));
  return {scale,ox:(300-(minX+maxX)*scale)/2,oy:(162-(minY+maxY)*scale)/2};
}
export function drawCircuitPlan(ctx,track,x,y,w,h,racers) {
  if(!atlas){atlas=new Image();atlas.src=new URL('../../art/circuits.webp',import.meta.url);}
  const index=TRACKS.findIndex(t=>t.id===track.id),{scale,ox,oy}=circuitProjection(track);
  if(atlas.naturalWidth)ctx.drawImage(atlas,index*300,0,300,162,x,y,w,h);
  for(const c of racers.toSorted((a,b)=>a.isPlayer-b.isPlayer)){
    ctx.beginPath();ctx.arc(x+(ox+c.x*scale)*w/300,y+(oy+c.y*scale)*h/162,c.isPlayer?4.2:3.1,0,Math.PI*2);
    ctx.fillStyle=c.color;ctx.fill();ctx.strokeStyle=c.isPlayer?'#fffbe9':'#14202a';ctx.lineWidth=c.isPlayer?1.7:.8;ctx.stroke();
  }
}
