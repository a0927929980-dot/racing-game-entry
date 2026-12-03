import { clamp, lerp } from '../core/math.js';
import { DISPLAY_SPEED_SCALE } from '../data/cars.js';

const wrap = (s, length) => (s % length + length) % length;

export function circuitFeatures(track, length, points) {
  const mountain = track.id === 'rainy_mountain';
  const crest = mountain ? 0.41 : track.id === 'night_city' ? 0.55 : 0.68;
  const rampS = length * crest;
  for (const p of points) {
    const turn = p.s / length * Math.PI * 2;
    const hill = Math.max(0, 1 - Math.abs(p.s - rampS) / 430);
    p.z = (mountain ? 37 : 12) * Math.sin(turn * 2) + (mountain ? 14 : 6) * Math.sin(turn * 3) + 62 * hill * hill * (3 - 2 * hill);
    if (track.id==='night_city' && p.s<1080) p.z += 80*Math.sin(Math.PI*p.s/1080)**2;
    p.bank = clamp(-p.curvature * 17, -0.14, 0.14);
  }
  function at(s, key) {
    const f = wrap(s, length) * points.length / length, i = Math.floor(f) % points.length;
    return lerp(points[i][key], points[(i + 1) % points.length][key], f % 1);
  }
  const boostPads = [0.115, crest - 100 / length, 0.77, 0.916].map((f, i) => ({
    s: f * length, d: [0.18, 0, -0.16, 0.14][i] * track.width, width: track.width * 0.37, length: 77,
  }));
  return { rampS, boostPads, groundZ: (s, d = 0) => at(s, 'z') + d * Math.tan(at(s, 'bank')), bankAtS: s => at(s, 'bank') };
}

export function stepDrafting(racers, length, dt) {
  for (const car of racers) {
    car.drafting = !car.finished && car.speed > 80 && racers.some(other => {
      if (other === car || other.finished || other.speed < 80 || Math.abs(car.d - other.d) > 27) return false;
      const gap = wrap(other.s - car.s, length);
      return gap >= 25 && gap <= 155 && Math.cos(other.angle - car.angle) > 0.75;
    });
    car.draftCharge = clamp(car.draftCharge + dt * (car.drafting ? 1 / 0.65 : -0.76), 0, 1);
  }
}

export function stepRoadFeatures(car, track, prevS, dt) {
  const length = track.totalLength, travel = wrap(car.s - prevS, length);
  const forward = travel > 0.0001 && travel < length * 0.05;
  const ground = track.groundZ(car.s, car.d);
  const crosses = s => forward && wrap(s - prevS, length) <= travel;
  if (car.airborne) {
    car.z += car.vz * dt - 170 * dt * dt;
    car.vz -= 340 * dt;
    if (car.z <= ground) {
      car.airborne = false;
      const aligned = Math.cos(car.angle - track.points[car.trackIdx].angle) > 0.75;
      if (!car.wallHitTimer && !car.spinTimer && aligned && Math.abs(car.d) < track.width * 0.49) {
        car.landingTimer = 1.15;
        car.boostTimer = Math.max(car.boostTimer, 0.75);
      }
      car.vz = 0;
    }
  } else if (crosses(track.rampS) && car.speed > 210 && Math.abs(car.d) < track.width / 2) {
    car.airborne = true;
    car.vz = clamp(car.speed * 0.26, 80, 154);
    car.z = ground + car.vz * dt;
  }
  car.groundZ = ground;
  if (!car.airborne) car.z = ground;
  if (car.airborne || !forward) return;
  for (const pad of track.boostPads) {
    if (crosses(pad.s - pad.length / 2) && Math.abs(car.d - pad.d) <= pad.width / 2) {
      car.padTimer = 0.95;
      car.boostTimer = Math.max(car.boostTimer, 0.95);
    }
  }
}

const upshifts = [58, 108, 158, 214, 285];
export function stepGears(car, dt) {
  const kmh = car.speed * DISPLAY_SPEED_SCALE, previous = car.gear;
  while (car.gear < 6 && kmh >= upshifts[car.gear - 1]) car.gear++;
  while (car.gear > 1 && kmh < upshifts[car.gear - 2] - 7) car.gear--;
  const low = car.gear > 1 ? upshifts[car.gear - 2] - 7 : 0;
  const fraction = clamp((kmh - low) / ((upshifts[car.gear - 1] || 365) - low), 0, 1);
  car.rpm = Math.round(lerp(car.gear === 1 ? 950 : 4800, 9000, fraction));
  car.shiftPop = previous === car.gear ? Math.max(0, car.shiftPop - dt) : 0.16;
}
