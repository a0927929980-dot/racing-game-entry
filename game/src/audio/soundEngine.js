const cues = {
  countdown: [440,0.14,'triangle'], go: [880,0.28,'triangle'], lap: [660,0.18,'triangle',880],
  item_pickup: [520,0.14,'sine',980], item_use: [360,0.18,'sawtooth',620],
  hit: [140,0.25,'square',65], shield_block: [640,0.18,'triangle',320],
};

export function createSoundEngine(initialMuted = false) {
  let muted = Boolean(initialMuted);
  let ctx, master, engine, engineLevel, skidLevel;

  function loop(source, type, hz, resonance) {
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = hz;
    filter.Q.value = resonance;
    const level = ctx.createGain();
    level.gain.value = 0;
    source.connect(filter).connect(level).connect(master);
    source.start();
    return level.gain;
  }

  function unlock() {
    if (muted) return;
    if (!ctx) {
      const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!Audio) return;
      try { ctx = new Audio(); } catch { return; }
      master = ctx.createGain();
      master.connect(ctx.destination);
      engine = ctx.createOscillator();
      engine.type = 'sawtooth';
      engineLevel = loop(engine, 'lowpass', 360, 0.7);
      const noise = ctx.createBufferSource();
      noise.buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = noise.buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      noise.loop = true;
      skidLevel = loop(noise, 'bandpass', 1350, 4.5);
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    master.gain.setTargetAtTime(1, ctx.currentTime, 0.012);
  }

  function note([hz, duration, wave, end], delay = 0) {
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(hz, t);
    if (end) osc.frequency.exponentialRampToValueAtTime(end, t + duration);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.exponentialRampToValueAtTime(0.09, t + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
    osc.connect(gain).connect(master);
    osc.start(t);
    osc.stop(t + duration);
  }

  function handleEvents(events) {
    if (muted || ctx?.state !== 'running') return;
    for (const { type, detail } of events) {
      if (type === 'finish') {
        [523,659,784].forEach((hz,i) => note([hz,i === 2 ? 0.32 : 0.14,'triangle'], i * 0.11));
      } else if (type === 'lap' || type === 'countdown' || detail?.isPlayer) {
        const cue = cues[detail?.go ? 'go' : type];
        if (cue) note(cue);
      }
    }
  }

  function stopContinuous() {
    if (!engineLevel) return;
    for (const level of [engineLevel, skidLevel]) level.setTargetAtTime(0, ctx.currentTime, 0.04);
  }

  function updateContinuous(hud) {
    if (muted || ctx?.state !== 'running') return;
    if (hud.phase !== 'racing' && hud.phase !== 'countdown') return stopContinuous();
    const speed = hud.speedKmh;
    const rpm = hud.phase === 'countdown' ? hud.launchRpm : Math.min(1, speed / 110) * 0.52 + (speed % 48) / 100;
    engine.frequency.setTargetAtTime(44 + rpm * 105 + (hud.nitroActive ? 28 : 0), ctx.currentTime, 0.055);
    engineLevel.setTargetAtTime(0.016 + rpm * 0.025, ctx.currentTime, 0.06);
    skidLevel.setTargetAtTime(hud.driftScore ? 0.027 : 0, ctx.currentTime, 0.04);
  }

  function setMuted(value) {
    muted = Boolean(value);
    if (muted && master) master.gain.setTargetAtTime(0, ctx.currentTime, 0.012);
    else unlock();
    return muted;
  }
  return { unlock, setMuted, isMuted: () => muted, updateContinuous, handleEvents, stopContinuous };
}
