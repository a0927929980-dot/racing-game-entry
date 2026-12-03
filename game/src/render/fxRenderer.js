function ring(c,x,y,r,color,fill=false) {
  c.beginPath();c.arc(x,y,r,0,Math.PI*2);
  if(fill){c.fillStyle=color;c.fill();}else{c.strokeStyle=color;c.lineWidth=2;c.stroke();}
}
export function drawWorldPowerups(c,powers,cars,t) {
  for(const box of powers.boxes) if(box.active) {
    c.save();c.translate(box.x,box.y);c.rotate(Math.PI/4);
    c.fillStyle='#154858';c.strokeStyle='#65fff4';c.lineWidth=2;
    c.fillRect(-11,-11,22,22);c.strokeRect(-11,-11,22,22);c.rotate(-Math.PI/4);
    c.fillStyle='#fffaae';c.font='bold 16px sans-serif';c.textAlign='center';c.fillText('?',0,6);c.restore();
  }
  for(const h of powers.hazards) {
    if(h.type==='oil')ring(c,h.x,h.y,h.radius*.83,'#21182ee6',true);
    else{c.fillStyle='#ffda3d';c.font='bold 25px sans-serif';c.fillText('☾',h.x-10,h.y+7);}
  }
  for(const a of powers.magnetArcs){
    c.beginPath();c.moveTo(a.x1,a.y1);c.lineTo(a.x2,a.y2);c.strokeStyle='#ff75c9';c.stroke();
  }
  for(const car of cars)if(car.shieldTimer>0){ring(c,car.x,car.y,26,'#22dbff2a',true);ring(c,car.x,car.y,26,'#55edff');}
  for(const m of powers.projectiles) {
    c.save();c.translate(m.x,m.y);c.rotate(m.angle);c.fillStyle='#ffdf52';c.fillRect(-21,-2,24,4);
    c.beginPath();c.moveTo(10,0);c.lineTo(-5,5);c.lineTo(-5,-5);c.fillStyle='#fff8d3';c.fill();c.restore();
  }
  for(const f of powers.fxEvents)ring(c,f.x,f.y,f.radius*(1-.75*f.timer/f.maxTimer),f.color);
}
export function drawWeatherOverlay(c,weather,w,h,t) {
  if(weather!=='rain')return;
  c.strokeStyle='#b8e6ff59';c.lineWidth=1.3;c.beginPath();
  for(let i=0;i<85;i++){
    const x=(i*97+t*520)%(w+120)-60,y=(i*61+t*980)%(h+120)-60;
    c.moveTo(x,y);c.lineTo(x-12,y+26);
  }
  c.stroke();
}
export function drawHeadlights(c,cars) {
  for(const car of cars) {
    c.save();c.translate(car.x,car.y);c.rotate(car.angle+car.visualSlipAngle);
    const beam=c.createLinearGradient(15,0,100,0);beam.addColorStop(0,'#f8ffe87a');beam.addColorStop(1,'#edfdea00');c.fillStyle=beam;
    for(const d of [-8,8]){c.beginPath();c.moveTo(18,d);c.lineTo(100,d-13);c.lineTo(100,d+13);c.fill();}
    c.restore();
  }
}
