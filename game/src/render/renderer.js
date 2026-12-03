import { clamp, lerp } from '../core/math.js';
import { drawCar } from './carRenderer.js';
import { drawWeatherOverlay, drawWorldPowerups } from './fxRenderer.js';
import { drawMinimap } from './minimapRenderer.js';
import { createTrackRenderer } from './trackRenderer.js';

export function createRenderer(canvas, trackModel) {
  const ctx = canvas.getContext('2d');
  const trackRenderer = createTrackRenderer(trackModel);
  const camera = {
    x: trackModel.points[0].x,
    y: trackModel.points[0].y,
    zoom: 1.0,
    initialized: false,
  };
  let timeSec = 0;

  function render(engine, dt = 1 / 60) {
    if (!engine) return;
    timeSec += Math.min(dt, 0.05);
    const p = engine.playerCar;

    const leadX = p.x + Math.cos(p.angle) * clamp(p.speed * 0.22, 0, 110);
    const leadY = p.y + Math.sin(p.angle) * clamp(p.speed * 0.22, 0, 110);
    const targetZoom = p.nitroActive || p.boostTimer > 0 ? 0.90 : 0.98;

    if (!camera.initialized) {
      camera.x = leadX;
      camera.y = leadY;
      camera.zoom = targetZoom;
      camera.initialized = true;
    } else {
      camera.x = lerp(camera.x, leadX, clamp(dt * 8, 0, 1));
      camera.y = lerp(camera.y, leadY, clamp(dt * 8, 0, 1));
      camera.zoom = lerp(camera.zoom, targetZoom, clamp(dt * 4, 0, 1));
    }

    for (let i = 0; i < engine.racers.length; i++) {
      trackRenderer.addSkidmark(engine.racers[i]);
    }

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = engine.trackModel.palette.bg;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.translate(w * 0.5, h * 0.5);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.x, -camera.y);

    trackRenderer.draw(ctx, engine.weather);
    drawWorldPowerups(ctx, engine.powerups, engine.racers, timeSec);

    if (engine.mode === 'time_trial' && engine.ghostSample) {
      drawCar(ctx, { ...engine.ghostSample, carDefId: p.carDefId, steerAngle: 0 }, {
        isGhost: true,
        weather: engine.weather,
        timeSec,
      });
    }

    for (let i = 0; i < engine.racers.length; i++) {
      drawCar(ctx, engine.racers[i], { weather: engine.weather, timeSec });
    }
    ctx.restore();

    drawWeatherOverlay(ctx, engine.weather, engine.racers, camera, w, h, timeSec);
    drawMinimap(ctx, engine.trackModel, engine.racers, w - 188, 62, 172, 124);
  }

  return { render };
}
