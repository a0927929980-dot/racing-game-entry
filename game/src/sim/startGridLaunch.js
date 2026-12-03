import { clamp } from '../core/math.js';

export function getGridSlot(track, index) {
  return { s: track.totalLength - 44 - index * 34, d: (index % 2 ? 1 : -1) * track.width * 0.21 };
}

export function createStartLights() {
  return { elapsed: 0, lights: 0, rpm: 0.12, sweet: false, perfect: false };
}

export function stepStartLights(start, input, dt) {
  start.elapsed += dt;
  const throttle = clamp(Number(input?.throttle) || 0, 0, 1);
  start.rpm = clamp(start.rpm + (throttle * 1.37 - 0.56) * dt, 0.12, 1);
  start.sweet = start.rpm >= 0.63 && start.rpm <= 0.87;
  start.lights = Math.min(5, 1 + Math.floor(start.elapsed / 0.47));
  return start.elapsed >= 2.4;
}

export function releaseGrid(start, player, input) {
  start.perfect = start.sweet && input?.throttle > 0;
  if (start.perfect) {
    player.boostTimer = 1.08;
    player.vx = Math.cos(player.angle) * 165;
    player.vy = Math.sin(player.angle) * 165;
    player.speed = 165;
  }
}
