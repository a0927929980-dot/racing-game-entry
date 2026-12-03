import { CARS, getCarDef } from '../data/cars.js';
import { tacticalEffects } from './fxRenderer.js';

function art(name) {
  const image=new Image();image.src=new URL('../../art/'+name+'.webp',import.meta.url);return image;
}
export function createRenderer(canvas,track) {
  const ctx=canvas.getContext('2d'), road=art(track.id), cars=art('chassis');
  const {stamp,powerups,rain}=tacticalEffects(ctx,art('tactical-fx'));
  const pads=track.boostPads.map(p=>track.sampleAtS(p.s,p.d)), trails=[];
  let clock=0;
  function drawCar(c,night,ghost=false) {
    const def=getCarDef(c.carDefId),length=def.visual.dimensions.length*1.23;
    ctx.save();ctx.translate(c.x,c.y);ctx.rotate(c.angle+(c.visualSlipAngle||0));
    ctx.globalAlpha=ghost||c.phantomTimer>0?.48:1;
    if(night)stamp(5,{x:57,y:0},92,42);
    if(c.shieldTimer>0)stamp(4,{x:0,y:0},65);
    if(c.nitroActive||c.boostTimer>0)stamp(6,{x:-29,y:0},40,28);
    if(cars.naturalWidth)ctx.drawImage(cars,CARS.indexOf(def)*216,0,216,136,-length/2,-length*.315,length,length*.63);
    else {ctx.fillStyle=def.visual.primaryColor;ctx.fillRect(-20,-9,40,18);}
    ctx.restore();
  }
  function render(e) {
    const p=e.playerCar, zoom=1.5-Math.min(.19,p.speed/3100),focus=p.finished?track.points[0]:p;
    ctx.fillStyle=track.palette.terrain;ctx.fillRect(0,0,1280,720);ctx.save();
    ctx.translate(p.finished?422:640,360);ctx.scale(zoom,zoom);ctx.translate(-focus.x,-focus.y);
    if(!p.finished)ctx.translate(-Math.cos(p.angle)*p.speed*.15,-Math.sin(p.angle)*p.speed*.15);
    if(road.naturalWidth)ctx.drawImage(road,-530,-530);
    for(const a of pads)stamp(7,a,38,30,a.angle);
    for(const h of track.puddles)if(!h.rainOnly||e.weather==='rain')stamp(8,h,h.radius*2,h.radius,-.23);
    for(const c of trails)stamp(9,c,16,24,c.angle);
    powerups(e.powerups);
    if(e.ghostSample)drawCar({...e.ghostSample,carDefId:p.carDefId},false,true);
    for(const c of e.racers)drawCar(c,e.weather==='night');
    ctx.restore();rain(clock,e.wetness??Number(e.weather==='rain'));
  }
  return {render,advance(e,dt){
    clock+=dt;
    if(dt&&e.phase==='racing')for(const c of e.racers)if(c.drifting)trails.push({x:c.x,y:c.y,angle:c.angle});
    if(trails.length>320)trails.splice(0,trails.length-320);
  }};
}
