export function tacticalEffects(ctx, atlas) {
  function stamp(cell,point,width,height=width,angle=0) {
    if(!atlas.naturalWidth)return;
    ctx.save();ctx.translate(point.x,point.y);ctx.rotate(angle);
    ctx.drawImage(atlas,cell*128,0,128,128,-width/2,-height/2,width,height);ctx.restore();
  }
  function powerups(p) {
    for(const b of p.boxes)if(b.active)stamp(0,b,35);
    for(const h of p.hazards)stamp(h.type==='oil'?2:1,h,h.radius*2);
    for(const m of p.projectiles)stamp(3,m,42,34,m.angle);
    for(const f of p.fxEvents){
      const radius=f.radius*(1-.75*f.timer/f.maxTimer);
      ctx.beginPath();ctx.arc(f.x,f.y,radius,0,Math.PI*2);ctx.strokeStyle=f.color;ctx.lineWidth=2;ctx.stroke();
    }
    for(const a of p.magnetArcs){
      ctx.beginPath();ctx.moveTo(a.x1,a.y1);ctx.lineTo(a.x2,a.y2);ctx.strokeStyle='#ff75c9';ctx.stroke();
    }
  }
  return {stamp,powerups,rain(time,wetness){
    if(!wetness)return;
    ctx.globalAlpha=wetness;
    for(let x=-128+(time*520)%128;x<1280;x+=128)for(let y=-128+(time*980)%128;y<720;y+=128)stamp(11,{x:x+64,y:y+64},128);
    ctx.globalAlpha=1;
  }};
}
