import { clamp, lerp } from '../core/math.js';
import { drawCar } from './carRenderer.js';
import { drawHeadlights, drawWeatherOverlay, drawWorldPowerups } from './fxRenderer.js';
import { drawMinimap } from './minimapRenderer.js';
import { createTrackRenderer } from './trackRenderer.js';
import { createTireTrails, drawVelocityStreaks, drawWheelAndExhaustFx } from './speedAndDriftFx.js';

export function createRenderer(canvas, trackModel) {
  const ctx = canvas.getContext('2d');
  const track = createTrackRenderer(trackModel);
  const trails = createTireTrails();
  const line = trackModel.sampleAtS(0);
  const camera = { x: 0, y: 0, zoom: 1, initialized: false };
  const w = canvas.width, h = canvas.height;
  let time = 0, finishers = 0, podiumPhoto;

  function advance(engine, dt) {
    if (engine.phase === 'paused') return;
    time += dt;
    trails.advance(engine.racers, dt);
    const p = engine.playerCar;
    const look = clamp(p.speed * 0.17, 0, 105);
    const follow = camera.initialized ? 1 - Math.exp(-dt * 9) : 1;
    const zoom = 1.56 - clamp(p.speed / 680, 0, 1) * 0.20;
    camera.x = lerp(camera.x, p.x + Math.cos(p.angle) * look, follow);
    camera.y = lerp(camera.y, p.y + Math.sin(p.angle) * look, follow);
    camera.zoom = lerp(camera.zoom, zoom, follow);
    camera.initialized = true;
    if (p.finished && engine.mode !== 'practice') {
      camera.zoom = 1.47;
      camera.x = line.x + w * 0.21 / camera.zoom;
      camera.y = line.y;
      finishers = engine.racers.filter(r => r.finished).length;
      if (!podiumPhoto && finishers >= Math.min(3, engine.racers.length)) {
        render(engine);
        podiumPhoto = document.createElement('canvas');
        podiumPhoto.width = w; podiumPhoto.height = h;
        podiumPhoto.getContext('2d').drawImage(canvas, 0, 0);
      }
      if (engine.phase === 'finished') render(engine);
    }
  }

  function render(engine) {
    if (engine.phase === 'finished' && podiumPhoto) {
      ctx.drawImage(podiumPhoto, 0, 0);
      return;
    }
    const photo = finishers > 0;
    const p = engine.playerCar;
    ctx.fillStyle = trackModel.palette.terrain;
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.x, -camera.y);
    track.draw(ctx, engine.weather);
    if (engine.weather === 'night') drawHeadlights(ctx, engine.racers);
    if (engine.phase === 'countdown' || (engine.phase === 'racing' && time < 3)) {
      const hud = engine.getHudSnapshot();
      ctx.save(); ctx.translate(line.x, line.y); ctx.rotate(line.angle);
      const y = -trackModel.width / 2 - 47;
      ctx.fillStyle = '#172231'; ctx.fillRect(-49, y - 9, 98, 18);
      for (let i = 0; i < 5; i++) {
        ctx.fillStyle = hud.phase === 'racing' ? '#83ff64' : i < hud.launchLights ? '#ff4939' : '#4b4a51';
        ctx.beginPath(); ctx.arc(-36 + i * 18, y, 6.4, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
    trails.draw(ctx);
    drawWorldPowerups(ctx, engine.powerups, engine.racers, time);
    if (engine.ghostSample) drawCar(ctx, { ...engine.ghostSample, carDefId: p.carDefId }, { isGhost: true });
    for (const r of engine.racers) {
      drawWheelAndExhaustFx(ctx, r, time);
      drawCar(ctx, r, { racers: engine.racers });
    }
    if (photo) {
      for (let i = 0; i < 100; i++) {
        const a = i * 2.39996 + time * 0.5, spread = Math.sqrt(i / 100);
        const x = line.x + Math.cos(a) * spread * 195, y = line.y + Math.sin(a) * spread * 130;
        ctx.save(); ctx.translate(x, y); ctx.rotate(a);
        ctx.fillStyle = ['#fff5c3', '#ffb739', '#fff', trackModel.palette.accent][i % 4];
        ctx.fillRect(0, 0, 2.5 + i % 4, 2); ctx.restore();
      }
    }
    ctx.restore();
    drawWeatherOverlay(ctx, engine.weather, w, h, time);
    if (!photo) {
      drawVelocityStreaks(ctx, p, w, h, time);
      drawMinimap(ctx, trackModel, engine.racers, w - 206, 52, 186, 122);
    }
  }
  return { advance, render };
}
