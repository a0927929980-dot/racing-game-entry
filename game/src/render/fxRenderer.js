import { getItemDef } from '../data/items.js';

export function drawWorldPowerups(ctx, powerups, racers, timeSec) {
  if (!powerups) return;

  // 1. Item boxes
  for (let i = 0; i < powerups.boxes.length; i++) {
    const b = powerups.boxes[i];
    if (!b.active) continue;
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(timeSec * 1.8 + b.id * 0.6);
    const pulse = 1 + Math.sin(timeSec * 5 + b.id) * 0.08;
    ctx.scale(pulse, pulse);

    ctx.fillStyle = 'rgba(14, 165, 233, 0.25)';
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.roundRect(-13, -13, 26, 26, 5);
    ctx.fill();
    ctx.stroke();

    ctx.rotate(-(timeSec * 1.8 + b.id * 0.6));
    ctx.fillStyle = '#FACC15';
    ctx.font = '900 16px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', 0, 1);
    ctx.restore();
  }

  // 2. Hazards (banana peels & oil slicks)
  for (let i = 0; i < powerups.hazards.length; i++) {
    const h = powerups.hazards[i];
    ctx.save();
    ctx.translate(h.x, h.y);
    if (h.type === 'banana') {
      ctx.fillStyle = '#FACC15';
      ctx.strokeStyle = '#854D0E';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 2, 11, Math.PI * 1.1, Math.PI * 1.9);
      ctx.quadraticCurveTo(0, -3, -10, 2);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.strokeStyle = '#A855F7';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(0, 0, h.radius * 0.9, h.radius * 0.68, 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  // 3. Magnet energy arcs
  for (let i = 0; i < powerups.magnetArcs.length; i++) {
    const arc = powerups.magnetArcs[i];
    ctx.save();
    ctx.strokeStyle = '#EC4899';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([8, 6]);
    ctx.lineDashOffset = -timeSec * 80;
    ctx.beginPath();
    ctx.moveTo(arc.x1, arc.y1);
    ctx.lineTo(arc.x2, arc.y2);
    ctx.stroke();
    ctx.restore();
  }

  // 4. Active car buff auras (shield hex ring, phantom glow)
  for (let i = 0; i < racers.length; i++) {
    const c = racers[i];
    if (c.shieldTimer > 0) {
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(timeSec * 1.5);
      ctx.strokeStyle = '#22D3EE';
      ctx.fillStyle = 'rgba(34, 211, 238, 0.14)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = (k * Math.PI) / 3;
        const px = Math.cos(a) * 28;
        const py = Math.sin(a) * 28;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  // 5. Projectiles (homing missile + target reticle)
  for (let i = 0; i < powerups.projectiles.length; i++) {
    const m = powerups.projectiles[i];
    ctx.save();
    ctx.translate(m.x, m.y);
    ctx.rotate(m.angle);
    ctx.fillStyle = '#EF4444';
    ctx.beginPath();
    ctx.moveTo(14, 0);
    ctx.lineTo(-9, -6);
    ctx.lineTo(-6, 0);
    ctx.lineTo(-9, 6);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#FDE047';
    ctx.beginPath();
    ctx.arc(-10, 0, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (m.targetId) {
      const target = racers.find((r) => r.id === m.targetId);
      if (target) {
        ctx.save();
        ctx.strokeStyle = '#EF4444';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(target.x, target.y, 26 + Math.sin(timeSec * 12) * 3, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  // 6. Transient FX rings (EMP shockwave, hit burst, shield break)
  for (let i = 0; i < powerups.fxEvents.length; i++) {
    const fx = powerups.fxEvents[i];
    const progress = 1 - fx.timer / Math.max(0.01, fx.maxTimer);
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - progress);
    ctx.strokeStyle = fx.color || '#38BDF8';
    ctx.lineWidth = fx.type === 'emp' ? 4 : 3;
    ctx.beginPath();
    ctx.arc(fx.x, fx.y, fx.radius * (0.25 + 0.75 * progress), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
}

export function drawWeatherOverlay(ctx, weather, racers, camera, width, height, timeSec) {
  if (weather === 'rain') {
    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.18)';
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.35)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    for (let i = 0; i < 85; i++) {
      const rx = ((i * 97 + timeSec * 520) % (width + 120)) - 60;
      const ry = ((i * 61 + timeSec * 980) % (height + 120)) - 60;
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 12, ry + 26);
    }
    ctx.stroke();
    ctx.restore();
  } else if (weather === 'night') {
    // Subtle dark atmosphere + warm dual headlight cones per car
    ctx.save();
    ctx.fillStyle = 'rgba(2, 6, 23, 0.42)';
    ctx.fillRect(0, 0, width, height);
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < racers.length; i++) {
      const c = racers[i];
      const sx = (c.x - camera.x) * camera.zoom + width * 0.5;
      const sy = (c.y - camera.y) * camera.zoom + height * 0.5;
      if (sx < -220 || sx > width + 220 || sy < -220 || sy > height + 220) continue;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(c.angle + (c.visualSlipAngle || 0));
      const grad = ctx.createRadialGradient(18, 0, 4, 150, 0, 170);
      grad.addColorStop(0, 'rgba(254, 240, 138, 0.34)');
      grad.addColorStop(1, 'rgba(254, 240, 138, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(14, -9);
      ctx.lineTo(185 * camera.zoom, -62 * camera.zoom);
      ctx.lineTo(185 * camera.zoom, 62 * camera.zoom);
      ctx.lineTo(14, 9);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  } else {
    // Sunny warm highlight
    const grad = ctx.createLinearGradient(0, 0, width * 0.4, height * 0.4);
    grad.addColorStop(0, 'rgba(253, 224, 71, 0.12)');
    grad.addColorStop(1, 'rgba(253, 224, 71, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  }
}

export function getItemBadgeMeta(itemId) {
  return getItemDef(itemId);
}
