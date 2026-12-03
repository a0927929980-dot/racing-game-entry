import { clamp } from '../core/math.js';

export function weatherFront(mode, lap=1) {
  const forecast = mode === 'dynamic' ? ['sunny', 'rain', 'night'] : [mode];
  const weather = forecast[Math.min(lap-1,forecast.length-1)];
  return {mode,forecast,weather,wetness:Number(weather==='rain'),nightness:Number(weather==='night')};
}
export function stepFront(front, lap, fraction, dt) {
  const plan = front.forecast;
  const index = Math.min(lap - 1, plan.length - 1);
  const approaching = plan[Math.min(index + 1, plan.length - 1)];
  const blend = clamp((fraction - 0.9) * 10, 0, 1);
  front.weather = plan[index];
  for (const [key, condition] of [['wetness','rain'],['nightness','night']]) {
    const target = (plan[index] === condition ? 1-blend : 0) + (approaching === condition ? blend : 0);
    front[key] += (target - front[key]) * (1 - Math.exp(-dt * 2));
  }
}
export function duel(player, rival, final = false) {
  if (!rival) return null;
  const timed = player.finishTimeMs != null && rival.finishTimeMs != null;
  const gapMs = timed ? player.finishTimeMs - rival.finishTimeMs :
    1000 * (rival.totalProgress - player.totalProgress) / Math.max(160, (rival.speed + player.speed) / 2);
  const won = final && timed && player.rank < rival.rank;
  return { name: rival.name, gapMs, won, bonus: won ? 250 : 0 };
}
