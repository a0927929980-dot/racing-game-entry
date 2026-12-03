// Original engine, skid, pit-radio cues and two race mixes, baked into one PCM sample bank.
import { writeFileSync } from 'node:fs';

const rate = 24000, duration = 21, data = new Float32Array(rate * duration);
const tau = 2*Math.PI;
let noise = 7;
const random = () => ((noise = (Math.imul(noise,1664525)+1013904223)>>>0)/2147483648)-1;
function sound(start, seconds, sample) {
  const offset = Math.round(start*rate);
  for (let i=0; i<Math.round(seconds*rate); i++) data[offset+i] += sample(i/rate);
}
const hz = n => 440*2**((n-69)/12);
const tone = (t,f) => Math.sin(tau*f*t)+.17*Math.sin(tau*f*t*3);
function pluck(start,f,seconds,volume) {
  sound(start,seconds,t=>tone(t,f)*volume*Math.min(1,t/.009)*Math.exp(-5*t/seconds));
}
for (const [slot,f] of [440,880,660,580,334,105,728].entries()) pluck(slot*.25,f,.22,.52);
[523,659,784].forEach((f,i)=>pluck(1.75+i*.1,f,.29,.37));
sound(2.5,.5,t=>.32*tone(t,48)+.15*tone(t,96)+.09*Math.sin(tau*240*t));
let filtered = 0;
sound(3,1,()=>{const last=filtered;filtered=.82*filtered+.18*random();return 1.5*(filtered-last);});
const scale = [0,7,12,14,7,10,12,19], roots=[38,38,34,36];
for (const [start,beat,final] of [[4,.15,false],[13.6,.115,true]]) {
  for(let step=0;step<64;step++){
    const t=start+step*beat, root=roots[step>>4], remaining=(64-step)*beat;
    if(step%4===0)pluck(t,hz(root),Math.min(.35,remaining),.4);
    if(step%2===0||final)pluck(t,hz(root+24+scale[step%8]),Math.min(.19,remaining),final?.16:.13);
    if(final&&step%4===2)pluck(t,hz(root+12),Math.min(.21,remaining),.18);
    if(step%8===0)sound(t,.11,u=>.27*Math.sin(tau*(52*u+.85*(1-Math.exp(-u*22))))*Math.exp(-u*45));
    if(step%2===1)sound(t,.04,u=>.075*random()*Math.exp(-u*100));
  }
}
const pcm=Buffer.alloc(44+data.length*2);
pcm.write('RIFF');pcm.writeUInt32LE(pcm.length-8,4);pcm.write('WAVEfmt ',8);
pcm.writeUInt32LE(16,16);pcm.writeUInt16LE(1,20);pcm.writeUInt16LE(1,22);pcm.writeUInt32LE(rate,24);
pcm.writeUInt32LE(rate*2,28);pcm.writeUInt16LE(2,32);pcm.writeUInt16LE(16,34);
pcm.write('data',36);pcm.writeUInt32LE(data.length*2,40);
data.forEach((v,i)=>pcm.writeInt16LE(Math.round(Math.max(-1,Math.min(1,v))*32767),44+i*2));
writeFileSync(new URL('../../game/art/race.wav',import.meta.url),pcm);
