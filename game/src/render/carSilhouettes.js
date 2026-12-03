const ink = '#111924';
const silver = '#b9d1d6';
const white = '#fff6e3';
const pathCache = new Map();

function panel(ctx, shape, fill, edge, width = 1.25) {
  let path = pathCache.get(shape);
  if (!path) {
    path = new Path2D(shape);
    pathCache.set(shape, path);
  }
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill(path);
  }
  if (edge) {
    ctx.strokeStyle = edge;
    ctx.lineWidth = width;
    ctx.stroke(path);
  }
}

function bothSides(ctx, draw) {
  draw();
  ctx.save();
  ctx.scale(1, -1);
  draw();
  ctx.restore();
}

function glass(ctx, shape) {
  const shade = ctx.createLinearGradient(-6, -16, 7, 16);
  shade.addColorStop(0, '#a6d7e3');
  shade.addColorStop(0.37, '#395569');
  shade.addColorStop(0.43, '#688697');
  shade.addColorStop(0.49, '#172c3d');
  shade.addColorStop(1, '#0c1925');
  panel(ctx, shape, shade, ink);
}

function tire(ctx, x, y, w, h, knobby) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#0c1119';
  ctx.strokeStyle = '#78818a';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.roundRect(-w / 2, -h / 2, w, h, 2);
  ctx.fill();
  ctx.stroke();
  if (knobby) {
    for (let i = 3; i < w - 1; i += 3.5) {
      ctx.fillStyle = '#45505a';
      ctx.fillRect(i - w / 2, 1 - h / 2, 1.7, h - 2);
    }
  } else {
    ctx.fillStyle = '#727982';
    ctx.fillRect(2 - w / 2, 1.5 - h / 2, w - 4, 1);
  }
  ctx.restore();
}

function gtCoupe(c, paint) {
  panel(c, 'M-40 -15 Q-38 -23 -25 -24 L-13 -24 -6 -19 12 -19 20 -23 Q34 -24 41 -15 L47 -7 47 7 41 15 Q34 24 20 23 L12 19 -6 19 -13 24 -25 24 Q-38 23 -40 15Z', paint, ink, 2);
  panel(c, 'M-31 -7 L43 -7 46 -3 -31 -3ZM-31 1 L46 1 45 4 -31 4Z', white);
  bothSides(c, () => {
    panel(c, 'M-37 -16 Q-33 -22 -20 -22 L-15 -22 -21 -18Z M15 -18 Q24 -24 35 -19 L28 -18Z', '#a7f9fb');
    panel(c, 'M-29 -17 L-18 -18 -5 -15 -16 -13Z M19 -15 L33 -15 29 -12 17 -11Z', ink);
    panel(c, 'M38 -17 L43 -13 44 -9 40 -11 34 -16Z', white, '#6bd8f7', 0.8);
    panel(c, 'M-40 -14 L-35 -18 -34 -14 -40 -10Z', '#ff5365');
  });
  glass(c, 'M-27 -12 L-12 -16 8 -14 18 -10 Q22 0 18 10 L8 14 -12 16 -27 12 Q-30 0 -27 -12Z');
  panel(c, 'M-17 -11 Q-8 -14 4 -11 L6 0 4 11 Q-8 14 -17 11 L-13 0Z', paint, ink);
  panel(c, 'M-32 -12 L-42 -17 -42 -13 -32 -8ZM-32 12 L-42 17 -42 13 -32 8Z', silver);
  panel(c, 'M-46 -25 L-40 -25 -39 -19 -40 19 -40 25 -46 25 -48 22 -47 -22Z', '#26384a', silver);
  panel(c, 'M42 -16 Q54 0 42 16 L46 14 Q55 0 46 -14Z', ink);
}

function openWheel(c, paint) {
  bothSides(c, () => {
    panel(c, 'M8 -4 L29 -22 15 -16 -4 -5 M30 -20 L29 -5 M-29 -21 L-13 -5 M-31 -6 L-31 -18', null, silver, 2.5);
    tire(c, 29, -20, 17, 10, false);
    tire(c, -30, -20, 21, 12, false);
    panel(c, 'M-30 -4 L-19 -15 2 -16 8 -12 -5 -6Z', paint, ink);
    panel(c, 'M-20 -12 L-10 -15 2 -15 -2 -13Z', white);
  });
  panel(c, 'M-46 -21 L-39 -22 -36 -18 -37 18 -39 22 -46 21Z', ink, silver);
  panel(c, 'M40 -23 L49 -25 51 -19 47 -12 46 12 51 19 49 25 40 23 43 13 40 4 40 -4 43 -13Z', paint, ink);
  panel(c, 'M-37 -4 L-21 -6 -11 -10 2 -10 13 -6 45 -3 46 3 13 6 2 10 -11 10 -21 6 -37 4Z', paint, ink);
  panel(c, 'M-37 0 L-15 -2 -5 0 -15 2ZM12 -3 L46 -1 46 1 13 3Z', '#ffe36d');
  glass(c, 'M-7 -6 Q3 -10 9 0 Q4 10 -7 6 Q-11 0 -7 -6Z');
  panel(c, 'M-4 -7 Q11 -9 13 0 Q10 9 -4 7 M5 0 L13 0', null, white, 2);
  c.fillStyle = '#ffda3a';
  c.beginPath();
  c.arc(-4, 0, 3.3, 0, 2 * Math.PI);
  c.fill();
}

function wedge(c, paint) {
  panel(c, 'M-47 8 L-40 5 -39 8 -46 11ZM-47 13 L-40 10 -39 13 -46 16Z', silver, ink);
  panel(c, 'M-42 -17 L-35 -21 -21 -21 -17 -19 18 -19 21 -20 40 -17 44 -13 44 13 40 17 21 20 18 19 -17 19 -21 21 -35 21 -42 17Z', '#fcf4ce', ink, 2);
  panel(c, 'M11 -16 L40 -15 42 -11 42 12 37 16 11 16Z', paint, ink);
  bothSides(c, () => {
    panel(c, 'M-38 -18 L-22 -20 16 -18 3 -15 -28 -16Z', '#e4a30b');
    panel(c, 'M27 -14 L38 -13 39 -7 28 -8Z', '#555449', ink);
    panel(c, 'M36 -13 L39 -13 39 -7 36 -7Z', white);
  });
  glass(c, 'M-32 -12 L-10 -16 6 -15 16 -12 16 12 6 15 -10 16 -32 12Z');
  panel(c, 'M-11 -12 L3 -13 7 13 -11 12Z', white, ink);
  for (let x = -30; x <= -16; x += 3.5) {
    c.fillStyle = '#121b25';
    c.fillRect(x, -11, 2, 22);
  }
  panel(c, 'M-42 -18 L-38 -18 -38 18 -42 18Z', ink, silver);
}

function truck(c, paint) {
  bothSides(c, () => {
    tire(c, -26, -22, 24, 13, true);
    tire(c, 27, -22, 23, 13, true);
  });
  panel(c, 'M-43 -15 L-38 -18 -17 -18 -13 -16 12 -16 16 -20 36 -20 41 -14 41 14 36 20 16 20 12 16 -13 16 -17 18 -38 18 -43 15Z', paint, ink, 2);
  panel(c, 'M-40 -13 L-15 -13 -15 13 -40 13Z', '#343838', silver);
  c.fillStyle = ink;
  c.strokeStyle = '#898b75';
  c.lineWidth = 2.5;
  c.beginPath();
  c.arc(-28, 0, 11, 0, 2 * Math.PI);
  c.fill();
  c.stroke();
  c.beginPath();
  c.arc(-28, 0, 5, 0, 2 * Math.PI);
  c.stroke();
  panel(c, 'M-38 -12 L-18 12 M-38 12 L-18 -12', null, '#d2ad6e', 1.6);
  glass(c, 'M-15 -13 L13 -14 20 -10 20 10 13 14 -15 13Z');
  panel(c, 'M-14 -12 L7 -12 8 12 -14 12Z', white, ink);
  panel(c, 'M21 -9 L35 -9 41 -6 41 6 35 9 21 9Z', paint, '#f3c374');
  panel(c, 'M41 -17 L46 -12 46 12 41 17 M39 -9 L46 -9 M39 9 L46 9', null, silver, 2.5);
  c.fillStyle = ink;
  c.fillRect(8, -15, 4.5, 30);
  for (let y = -13; y < 14; y += 4.5) {
    c.fillStyle = '#fff5b9';
    c.fillRect(8.7, y, 2.6, 3);
  }
}

function splitNose(c, paint) {
  panel(c, 'M-45 -16 L-39 -22 -21 -26 -4 -22 12 -21 45 -17 50 -12 24 -6 29 0 24 6 50 12 45 17 12 21 -4 22 -21 26 -39 22 -45 16 -32 8 -40 0 -32 -8Z', paint, ink, 2);
  bothSides(c, () => {
    panel(c, 'M-38 -20 L-21 -24 -8 -20 -22 -17Z M6 -18 L43 -16 48 -13 23 -12Z', '#ccbbff');
    panel(c, 'M-37 -16 L-22 -17 -7 -13 -19 -8 -34 -9Z', ink);
    panel(c, 'M-34 -19 L-22 -22 -8 -19 M13 -19 L44 -16 47 -14', null, '#78fff0', 2.3);
    panel(c, 'M-42 -13 L-48 -12 -44 -9 -37 -10ZM-41 -8 L-46 -6 -42 -4 -35 -5Z', silver);
  });
  glass(c, 'M-23 0 Q-12 -14 8 -12 L26 0 8 12 Q-12 14 -23 0Z');
  panel(c, 'M-42 0 L-19 -4 16 0 -20 4Z', '#e0cdff', ink);
}

function muscle(c, paint) {
  bothSides(c, () => {
    panel(c, 'M-22 -21 L-8 -23 6 -22 6 -19 -9 -19 -22 -17Z', silver, ink);
  });
  panel(c, 'M-44 -19 L-38 -23 -19 -24 -12 -20 17 -18 24 -20 43 -19 47 -16 47 16 43 19 24 20 17 18 -12 20 -19 24 -38 23 -44 19Z', paint, ink, 2);
  bothSides(c, () => {
    panel(c, 'M-42 -8 L45 -8 46 -3 -42 -3Z', white);
    panel(c, 'M-40 -18 L-20 -21 -13 -18 -24 -17Z', '#a6ccff');
    panel(c, 'M43 -17 L46 -16 46 -9 43 -10Z', white);
    panel(c, 'M-44 -18 L-42 -19 -42 -10 -44 -10Z', '#fa5367');
  });
  glass(c, 'M-34 -13 L-20 -17 -4 -15 7 -12 8 12 -3 15 -20 17 -34 13Z');
  panel(c, 'M-23 -13 L-12 -13 -8 13 -22 13Z', paint, ink);
  panel(c, 'M12 -6 L20 -9 31 -7 34 -4 34 4 31 7 20 9 12 6Z', '#92a3ab', ink);
  panel(c, 'M16 -4 L24 -7 30 -6 30 6 24 7 16 4Z', '#e9f6ef', '#485d66');
  panel(c, 'M29 -6 L32 -5 32 5 29 6Z', ink);
}

const bodies = { apex_gt: gtCoupe, vortex_x: openWheel, drift_86: wedge, dune_ranger: truck, phantom_ev: splitNose, iron_bull: muscle };

export function drawCarSilhouette(ctx, carDef, state = {}) {
  const paint = ctx.createLinearGradient(0, -25, 0, 25);
  paint.addColorStop(0, white);
  paint.addColorStop(0.22, carDef.visual.primaryColor);
  paint.addColorStop(0.55, carDef.visual.primaryColor);
  paint.addColorStop(1, '#263341');
  ctx.save();
  ctx.lineJoin = 'round';
  bodies[carDef.id](ctx, paint);
  if (state.braking) {
    ctx.fillStyle = '#ff385a';
    ctx.fillRect(-40, -14, 2, 6);
    ctx.fillRect(-40, 8, 2, 6);
  }
  ctx.restore();
}

export function renderCarPreviewCanvas(canvas, carDef) {
  const c = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  c.clearRect(0, 0, w, h);
  c.save();
  c.translate(w * 0.5, h * 0.5);
  const wash = c.createRadialGradient(0, 0, 0, 0, 0, w * 0.55);
  wash.addColorStop(0, carDef.visual.primaryColor + '4d');
  wash.addColorStop(1, carDef.visual.primaryColor + '00');
  c.fillStyle = wash;
  c.fillRect(-w / 2, -h / 2, w, h);
  c.rotate(-0.29);
  const scale = Math.min(w / 111, h / 79);
  c.scale(scale, scale);
  c.shadowColor = '#000b';
  c.shadowBlur = 7;
  c.shadowOffsetY = 5;
  c.fillStyle = '#121b24';
  c.beginPath();
  c.ellipse(-1, 2, 42, 17, 0, 0, 2 * Math.PI);
  c.fill();
  c.shadowColor = 'transparent';
  drawCarSilhouette(c, carDef);
  c.restore();
}
