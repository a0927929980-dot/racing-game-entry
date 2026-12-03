import { clamp } from '../core/math.js';

const wearRates = {soft:1.65,hard:0.72,wet:1.12};
export const COMPOUNDS = Object.keys(wearRates);
export function mountTires(car, compound) {
  car.compound = COMPOUNDS.includes(compound) ? compound : 'hard';
  car.tires = [100, 100, 100, 100];
  car.tireTemp = 74;
}

export function pitLane(width, length) {
  return { start: length - 310, service: length - 60, end: 65, d: width / 2 + 23, width: 36 };
}

export function pitOpen(pit, s) {
  return pit && (s >= pit.start || s <= pit.end);
}

export function aiPitLine(car, track) {
  const pit = track.pitLane;
  if (!pit || !car.tires) return null;
  const s = car.s > track.totalLength / 2 ? car.s - track.totalLength : car.s;
  if (s < -650 || s > pit.end) return null;
  if (!car.pitIntent && (car.weather === 'rain' && car.compound !== 'wet' || Math.min(...car.tires) < 40)) car.pitIntent = true;
  if (!car.pitIntent) return null;
  if (s > 25) car.pitIntent = false;
  return pit.d * clamp((s + 620) / 315, 0, 1) * clamp((pit.end - s) / 70, 0, 1);
}

export function tireGrip(car, wet) {
  const life = Math.min(...car.tires);
  const peak = car.compound === 'wet' ? 0.97 + 0.21 * wet : car.compound === 'soft' ? 1.09 - 0.11 * wet : 1;
  return peak * (1 - Math.max(0, 40 - life) * 0.005) * (1 - Math.max(0, car.tireTemp - 103) * 0.003);
}

export function stepTires(car, track, prevS, dt) {
  const pace = clamp(car.speed / 475, 0, 1.6);
  const load = (car.drifting ? 1 : 0) + car.brake + (car.surface === 'offroad' ? 1.5 : 0);
  const target = 54 + 28 * pace + load * 22 - 10 * (car.wetness ?? 0);
  car.tireTemp += (target - car.tireTemp) * (1 - Math.exp(-dt * 0.35));
  const abrasion = dt * pace * (0.27 + load * 0.6) * wearRates[car.compound];
  for (let i = 0; i < 4; i++) {
    const outside = ((i % 2 ? -1 : 1) * car.steerAngle);
    car.tires[i] = Math.max(0, car.tires[i] - abrasion * (1 + outside * 0.32 + (i < 2 ? car.brake : Number(car.drifting)) * 0.45));
  }
  car.pitTimer = Math.max(0, car.pitTimer - dt);
  const pit = track?.pitLane;
  if (!pit || prevS >= pit.service || car.s < pit.service || car.s - prevS > 80 || Math.abs(car.d - pit.d) > pit.width / 2 || car.airborne) return;
  if (car.pitLap === car.lap) return;
  mountTires(car, car.weather === 'rain' ? 'wet' : car.pitCompound);
  car.pitLap = car.lap;
  car.pitStops++;
  car.pitTimer = 2.4;
  car.slowTimer = car.spinTimer = car.wobbleTimer = 0;
  car.slowMult = 1;
}
