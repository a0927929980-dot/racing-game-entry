import { angleDiff, clamp } from '../game/src/core/math.js';
import { getCarDef } from '../game/src/data/cars.js';

export function drive(engine,kind,tick,variation=0) {
  if(engine.phase==='countdown') return {throttle:Number(tick>95)};
  const car=engine.playerCar,track=engine.trackModel,stats=getCarDef(car.carDefId).physics;
  const gap=track.totalLength-car.s;
  let limit=stats.maxSpeed*1.23;
  for(const d of [0,50,120,220,325]){
    const curvature=Math.abs(track.sampleAtS(car.s+d).curvature);
    if(curvature>.001)limit=Math.min(limit,Math.hypot(stats.handling*(engine.weather==='rain'?.79:.92)/curvature,Math.sqrt(stats.brakeDecel*1.45*d)));
  }
  const lane=Math.sin(car.s/420)*12-8 + (variation%5-2)*4;
  const target=track.sampleAtS(car.s+55+car.speed*.20,lane);
  const angle=angleDiff(car.angle,Math.atan2(target.y-car.y,target.x-car.x));
  const steer=clamp(angle*3.25,-1,1), brake=clamp((car.speed-limit-8)/65,0,1);
  const input={throttle:brake?0:1,brake,steer,drift:Math.abs(steer)>.35,nitro:false,useItem:false};
  if(kind==='cover' && car.lap===2 && gap<1150) {
    input.drift=true;
    if(!car.drifting && Math.abs(input.steer)<.23)input.steer=-.26;
    if(car.drifting)input.steer=clamp((input.steer-.18*car.driftDir)/.82,-1,1);
    input.nitro=gap<440+variation%4*40;input.throttle=1;input.brake=0;
  }else if(kind==='finish' || kind==='cup'){
    input.useItem=true;input.nitro=!brake && Math.abs(steer)<.25;
  }else if(kind==='combat'){
    const nearby=engine.racers.some(r=>r!==car && Math.hypot(r.x-car.x,r.y-car.y)<195);
    input.useItem=nearby && Math.abs(track.sampleAtS(car.s+85).curvature)>.0028;
  }
  return input;
}
