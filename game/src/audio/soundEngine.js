const cues={countdown:[440,.13],go:[880,.25],lap:[660,.2],item_pickup:[580,.12],
  item_use:[334,.17],hit:[105,.25],shield_block:[728,.18]};
const arpeggio=[0,7,12,14,7,10,12,19], bass=[38,38,34,36];
export function createSoundEngine(muted=false) {
  let ctx,master,motor,volume,skid,step=0,nextBeat=0;
  function gain(source,filter,hz){
    const f=ctx.createBiquadFilter(),v=ctx.createGain();
    f.type=filter; f.frequency.value=hz;v.gain.value=0;
    source.connect(f).connect(v).connect(master);source.start();return v.gain;
  }
  function unlock(){
    if(muted)return;
    if(!ctx){
      try{ctx=new AudioContext();}catch{return;}
      master=ctx.createGain();master.connect(ctx.destination);
      motor=ctx.createOscillator();motor.type='sawtooth';volume=gain(motor,'lowpass',340);
      const noise=ctx.createBufferSource();
      noise.buffer=ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate);
      const samples=noise.buffer.getChannelData(0);
      for(let i=0;i<samples.length;i++)samples[i]=Math.random()*2-1;
      noise.loop=true;skid=gain(noise,'bandpass',1400);
    }
    if(ctx.state==='suspended')ctx.resume().catch(()=>{});
    master.gain.setTargetAtTime(.7,ctx.currentTime,.015);
  }
  function note(hz,duration,wave='triangle',level=.08,t=ctx.currentTime){
    const osc=ctx.createOscillator(),g=ctx.createGain();
    osc.type=wave;osc.frequency.value=hz;g.gain.setValueAtTime(.0001,t);
    g.gain.exponentialRampToValueAtTime(level,t+.009);g.gain.exponentialRampToValueAtTime(.0001,t+duration);
    osc.connect(g).connect(master);osc.start(t);osc.stop(t+duration);
  }
  const ready=()=>!muted && ctx?.state==='running';
  function stopContinuous(){
    if(!ctx)return;
    for(const param of [volume,skid])param.setTargetAtTime(0,ctx.currentTime,.025);
    step=0;nextBeat=0;
  }
  function updateContinuous(h){
    if(!ready())return;
    if(h.phase!=='racing' && h.phase!=='countdown')return stopContinuous();
    const rpm=h.phase==='countdown'?h.launchRpm:h.rpm/9000,now=ctx.currentTime;
    motor.frequency.setTargetAtTime(40+rpm*114,now,.04);volume.setTargetAtTime(.015+rpm*.027,now,.04);
    skid.setTargetAtTime(h.driftScore>0?.025:0,now,.055);
    if(h.phase!=='racing' || now+.025<nextBeat)return;
    const final=h.totalLaps && h.lap===h.totalLaps;
    const t=Math.max(nextBeat,now),root=bass[(step>>4)%4],hz=n=>440*2**((n-69)/12);
    if(step%4===0)note(hz(root),.24,'sine',.105,t);
    if(step%2===0 || final)note(hz(root+24+arpeggio[step%8]),final?.12:.17,'triangle',final?.038:.029,t);
    if(final && step%4===2)note(hz(root+12),.13,'triangle',.05,t);
    nextBeat=t+(final?.122:.151);step++;
  }
  function handleEvents(events){
    if(!ready())return;
    for(const {type,detail} of events){
      if(type==='finish') [523,659,784].forEach((hz,i)=>note(hz,.29,'triangle',.07,ctx.currentTime+i*.10));
      else if(type==='countdown'||type==='lap'||detail?.isPlayer){
        const cue=cues[detail?.go?'go':type];if(cue)note(...cue);
      }
    }
  }
  function setMuted(value){muted=!!value;if(muted && master)master.gain.setTargetAtTime(0,ctx.currentTime,.013);else unlock();return muted;}
  return {unlock,handleEvents,updateContinuous,stopContinuous,setMuted};
}
