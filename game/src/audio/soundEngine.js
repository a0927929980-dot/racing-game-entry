export function createSoundEngine(initialMuted = false) {
  let muted = Boolean(initialMuted);
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let driftNode = null;
  let driftGain = null;

  function ensureContext() {
    if (muted) return null;
    if (!ctx) {
      const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!AC) return null;
      try {
        ctx = new AC();
      } catch {
        return null;
      }
    }
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function ensureLoops(ac) {
    if (!ac || engineOsc) return;
    try {
      engineOsc = ac.createOscillator();
      engineOsc.type = 'sawtooth';
      const filter = ac.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 320;
      engineGain = ac.createGain();
      engineGain.gain.value = 0;
      engineOsc.connect(filter);
      filter.connect(engineGain);
      engineGain.connect(ac.destination);
      engineOsc.start();

      // Filtered noise buffer for drift screech
      const len = ac.sampleRate;
      const buf = ac.createBuffer(1, len, ac.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      driftNode = ac.createBufferSource();
      driftNode.buffer = buf;
      driftNode.loop = true;
      const bp = ac.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1350;
      bp.Q.value = 4.5;
      driftGain = ac.createGain();
      driftGain.gain.value = 0;
      driftNode.connect(bp);
      bp.connect(driftGain);
      driftGain.connect(ac.destination);
      driftNode.start();
    } catch {
      // Ignore WebAudio node creation errors in restricted environments
    }
  }

  function beep(freq, dur, type = 'sine', vol = 0.08, slideTo = null) {
    if (muted || !ctx || ctx.state !== 'running') return;
    try {
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
      gain.gain.setValueAtTime(vol, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + dur + 0.01);
    } catch {
      // No-op
    }
  }

  function unlock() {
    const ac = ensureContext();
    if (ac) ensureLoops(ac);
  }

  function setMuted(next) {
    muted = Boolean(next);
    if (muted) stopContinuous();
    else unlock();
    return muted;
  }

  function stopContinuous() {
    if (!ctx) return;
    const t = ctx.currentTime;
    if (engineGain) engineGain.gain.setTargetAtTime(0, t, 0.04);
    if (driftGain) driftGain.gain.setTargetAtTime(0, t, 0.04);
  }

  function updateContinuous(hud) {
    if (muted || !ctx || ctx.state !== 'running' || !hud || hud.phase !== 'racing') {
      stopContinuous();
      return;
    }
    ensureLoops(ctx);
    const t = ctx.currentTime;
    const spd = Math.min(1.4, (hud.speedKmh || 0) / 220);
    if (engineOsc && engineGain) {
      engineOsc.frequency.setTargetAtTime(58 + spd * 115 + (hud.nitroActive ? 38 : 0), t, 0.05);
      engineGain.gain.setTargetAtTime(0.018 + spd * 0.025, t, 0.06);
    }
    if (driftGain) {
      driftGain.gain.setTargetAtTime(hud.driftTier > 0 || hud.driftScore > 0 ? 0.028 : 0, t, 0.04);
    }
  }

  function handleEvents(events) {
    if (muted || !Array.isArray(events) || !ctx || ctx.state !== 'running') return;
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (!ev) continue;
      if (ev.type === 'countdown') {
        beep(ev.detail?.go ? 880 : 440, ev.detail?.go ? 0.28 : 0.14, 'triangle', 0.11);
      } else if (ev.type === 'item_pickup' && ev.detail?.isPlayer) {
        beep(520, 0.14, 'sine', 0.09, 980);
      } else if (ev.type === 'item_use' && ev.detail?.isPlayer) {
        beep(360, 0.18, 'sawtooth', 0.08, 620);
      } else if (ev.type === 'hit' && ev.detail?.isPlayer) {
        beep(140, 0.25, 'square', 0.10, 65);
      } else if (ev.type === 'shield_block' && ev.detail?.isPlayer) {
        beep(640, 0.18, 'triangle', 0.09, 320);
      } else if (ev.type === 'lap') {
        beep(660, 0.18, 'triangle', 0.10, 880);
      } else if (ev.type === 'finish') {
        beep(523, 0.14, 'triangle', 0.10);
        setTimeout(() => beep(659, 0.14, 'triangle', 0.10), 110);
        setTimeout(() => beep(784, 0.30, 'triangle', 0.11), 220);
      }
    }
  }

  return {
    unlock,
    setMuted,
    isMuted: () => muted,
    updateContinuous,
    handleEvents,
    stopContinuous,
  };
}
