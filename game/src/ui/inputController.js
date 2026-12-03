import { clamp } from '../core/math.js';

export function createInputController(stage, active, commands) {
  const keys = new Set();
  let mouse = false, wheel = 0, target = 0, buttons = 0, item = false;
  function clear() { keys.clear(); buttons = 0; target = wheel = 0; item = false; }
  function toggleMouse() { clear(); mouse = !mouse; }
  window.addEventListener('keydown', e => {
    if (!active()) return;
    if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
    keys.add(e.code);
    if (e.repeat) return;
    if (e.code === 'KeyE') item = true;
    commands[e.code]?.();
  });
  window.addEventListener('keyup', e => keys.delete(e.code));
  window.addEventListener('blur', clear);
  window.addEventListener('pointermove', e => {
    if (!mouse || !active()) return;
    const bounds = stage.getBoundingClientRect();
    target = clamp((e.clientX - bounds.left - bounds.width / 2) / (bounds.width * .32),-1,1);
  });
  stage.addEventListener('mousedown', e => {
    if (mouse && active() && !e.target.closest('button')) buttons = e.buttons;
  });
  window.addEventListener('mouseup', e => { buttons = e.buttons; });
  window.addEventListener('pointercancel', clear);
  stage.addEventListener('contextmenu', e => { if (mouse && active()) e.preventDefault(); });
  function read(dt) {
    const down = (...codes) => Number(codes.some(k=>keys.has(k)));
    wheel += (target-wheel)*(1-Math.exp(-dt*12));
    const useItem = item; item = false;
    return {throttle: down('KeyW','ArrowUp') || Number(mouse && (buttons&1)>0), brake: down('KeyS','ArrowDown'),
      steer: clamp(down('KeyD','ArrowRight')-down('KeyA','ArrowLeft')+(mouse?wheel:0),-1,1),
      drift: keys.has('Space') || (mouse && (buttons&2)>0), nitro: !!down('ShiftLeft','ShiftRight'), useItem};
  }
  return {read,clear,toggleMouse,get mouse(){return mouse;}};
}
