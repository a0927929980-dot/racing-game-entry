const cues=['countdown','go','lap','item_pickup','item_use','hit','shield_block','finish'];
export function createSoundEngine(muted=false) {
  let ctx, master, bank, motor, skid, music, final;
  function voice(start,end,level,loop=false) {
    const node=ctx.createBufferSource(),volume=ctx.createGain();
    node.buffer=bank;node.loop=loop;node.loopStart=start;node.loopEnd=end;
    volume.gain.value=level;node.connect(volume).connect(master);
    node.start(0,start,loop?undefined:end-start);
    return {node,volume:volume.gain};
  }
  function unlock(){
    if(muted)return;
    if(!ctx){
      try{ctx=new AudioContext();}catch{return;}
      master=ctx.createGain();master.connect(ctx.destination);
      fetch(new URL('../../art/race.wav',import.meta.url)).then(r=>r.arrayBuffer()).then(b=>ctx.decodeAudioData(b)).then(b=>{bank=b;}).catch(()=>{});
    }
    ctx.resume().catch(()=>{});
  }
  function stopContinuous(){
    for(const v of [motor,skid,music])v?.node.stop();
    motor=skid=music=null;
  }
  function updateContinuous(h){
    if(!bank||muted)return;
    if(h.phase!=='racing' && h.phase!=='countdown')return stopContinuous();
    motor??=voice(2.5,3,.11,true);skid??=voice(3,4,0,true);
    const rpm=h.phase==='countdown'?h.launchRpm:h.rpm/9000;
    motor.node.playbackRate.setTargetAtTime(.8+rpm*2.35,ctx.currentTime,.04);
    skid.volume.setTargetAtTime(h.driftScore>0?.12:0,ctx.currentTime,.05);
    if(h.phase!=='racing')return;
    const last=h.lap===h.totalLaps;
    if(!music||last!==final){
      music?.node.stop();music=last?voice(13.6,20.96,.25,true):voice(4,13.6,.25,true);final=last;
    }
  }
  function handleEvents(events){
    if(!bank||muted)return;
    for(const {type,detail} of events){
      const id=cues.indexOf(detail?.go?'go':type);
      if(id>=0 && (id<3||id===7||detail?.isPlayer))voice(id*.25,id===7?2.25:(id+1)*.25,.16);
    }
  }
  function setMuted(value){muted=!!value;if(muted)stopContinuous();else unlock();if(master)master.gain.value=+!muted;return muted;}
  return {unlock,setMuted,updateContinuous,stopContinuous,handleEvents};
}
