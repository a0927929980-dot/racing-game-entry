import { CARS, getCarDef } from '../data/cars.js';
import { drawWorldPowerups, drawWeatherOverlay, drawHeadlights } from './fxRenderer.js';

function loadArt(name) {
  const image = new Image();
  image.src = new URL('../../art/' + name + '.webp', import.meta.url).href;
  return image;
}

export function createRenderer(canvas, track) {
  const ctx = canvas.getContext('2d'), asphalt = loadArt(track.id), sprites = loadArt('chassis');
  let clock = 0;
  const trails = [];
  function drawCar(car, ghost) {
    const def = getCarDef(car.carDefId), i = CARS.indexOf(def);
    const length = def.visual.dimensions.length * 1.23;
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle + (car.visualSlipAngle || 0));
    ctx.globalAlpha = ghost || car.phantomTimer > 0 ? 0.48 : 1;
    if (car.nitroActive || car.boostTimer > 0) {
      ctx.fillStyle = '#63fcff';
      for (const side of [-7,7]) {
        ctx.beginPath(); ctx.moveTo(-18,side-3); ctx.lineTo(-44,side); ctx.lineTo(-18,side+3); ctx.fill();
      }
    }
    if (sprites.naturalWidth) ctx.drawImage(sprites,i*216,0,216,136,-length/2,-length*.315,length,length*.63);
    else { ctx.fillStyle=def.visual.primaryColor; ctx.fillRect(-20,-9,40,18); }
    ctx.restore();
  }
  function render(engine) {
    const p=engine.playerCar, zoom=1.5-Math.min(.19,p.speed/3100);
    const finished=p.finished, point=finished ? track.points[0] : p;
    ctx.fillStyle=track.palette.terrain; ctx.fillRect(0,0,1280,720);
    ctx.save(); ctx.translate(finished ? 422 : 640,360); ctx.scale(zoom,zoom);
    ctx.translate(-point.x,-point.y);
    if(!finished) ctx.translate(-Math.cos(p.angle)*p.speed*.15,-Math.sin(p.angle)*p.speed*.15);
    if(asphalt.naturalWidth) ctx.drawImage(asphalt,-530,-530);
    for(const pad of track.boostPads) {
      const a=track.sampleAtS(pad.s,pad.d);
      ctx.save(); ctx.translate(a.x,a.y); ctx.rotate(a.angle);
      ctx.fillStyle='#2aefff'; ctx.font='bold 22px system-ui'; ctx.textAlign='center'; ctx.fillText('›››',0,8); ctx.restore();
    }
    for(const puddle of track.puddles) if(!puddle.rainOnly || engine.weather==='rain') {
      ctx.beginPath(); ctx.ellipse(puddle.x,puddle.y,puddle.radius,puddle.radius*.45,-.23,0,Math.PI*2);
      ctx.fillStyle='#a3d4df66'; ctx.fill();
    }
    ctx.fillStyle='#10141da6';
    for(const [x,y,angle] of trails) {
      ctx.save(); ctx.translate(x,y); ctx.rotate(angle);
      ctx.fillRect(-16,-10,13,3); ctx.fillRect(-16,7,13,3); ctx.restore();
    }
    if(engine.weather==='night') drawHeadlights(ctx,engine.racers);
    drawWorldPowerups(ctx,engine.powerups,engine.racers,clock);
    if(engine.ghostSample) drawCar({...engine.ghostSample,carDefId:p.carDefId},true);
    for(const car of engine.racers) drawCar(car);
    ctx.restore();
    drawWeatherOverlay(ctx,engine.weather,1280,720,clock);
  }
  return {render, advance(engine,dt) {
    clock+=dt;
    if(!dt || engine.phase!=='racing') return;
    for(const car of engine.racers) if(car.drifting) trails.push([car.x,car.y,car.angle]);
    if(trails.length>320) trails.splice(0,trails.length-320);
  }};
}
