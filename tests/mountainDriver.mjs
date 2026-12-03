import { drive } from './raceDriver.mjs';
import { angleDiff, clamp } from '../game/src/core/math.js';

export function mountainDrive(engine,tick,variant,lane='wall'){
  const input=drive(engine,'combat',tick,variant);
  if(engine.phase==='countdown')return input;
  const car=engine.playerCar,track=engine.trackModel,arrow=track.totalLength*.28;
  const gap=track.rampS-car.s;
  const release=lane==='pack'?150+variant%6*14:245+variant%9*8;
  if(car.activeItem==='shield')input.useItem=car.s>arrow-235;
  else if(car.activeItem==='missile'||car.activeItem==='emp') input.useItem=Boolean(car.shieldTimer)? gap<release:car.s<arrow-150;
  else input.useItem=Boolean(car.activeItem);
  if(gap>0&&gap<560){
    const side=variant%3?1:-1;
    let offset=side*(track.width*.5+track.curbWidth+12);
    if(lane==='pack'){
      const rivals=engine.racers.filter(r=>r!==car && r.totalProgress>car.totalProgress-28 && r.totalProgress<car.totalProgress+95);
      const closest=rivals.sort((a,b)=>Math.abs(a.s-car.s)-Math.abs(b.s-car.s))[0];
      offset=clamp(closest?.d ?? 0,-18,18);
    }
    const line=track.sampleAtS(car.s+60+car.speed*.14,offset);
    const steer=angleDiff(car.angle,Math.atan2(line.y-car.y,line.x-car.x));
    input.steer=clamp(2.45*steer,-1,1);
    input.drift=false;
    input.throttle=1;input.brake=0;
  }
  return input;
}
