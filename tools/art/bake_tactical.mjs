// The tactical camera uses the original v2 hand-drawn landscapes and six silhouettes.
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openChrome } from '../../tests/offlineChrome.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url)), snapshot=await mkdtemp(join(tmpdir(),'apex-v2-art-'));
let chrome;
try {
  const archive=execFileSync('git',['archive','2e357dd5e6d5d5615f9f0de2378b920bf28b92d5','game'],{cwd:root});
  execFileSync('tar',['-xf','-','-C',snapshot],{input:archive});
  await symlink(join(root,'game'),join(snapshot,'game/live'),'dir');
  chrome=await openChrome(join(snapshot,'game'));await chrome.navigate();await chrome.waitFor('!!window.__gameState');
  async function bake(id,source){
    const data=await chrome.evaluate('(async()=>{'+source+";return canvas.toDataURL('image/webp',.93).split(',')[1]})()");
    await writeFile(join(root,'game/art',id+'.webp'),Buffer.from(data,'base64'));
  }
  for(const id of ['night_city','desert_offroad','rainy_mountain'])await bake(id,`
    const {createTrackRenderer}=await import('./src/render/trackRenderer.js');
    const {createTrackModel}=await import('./live/src/sim/trackModel.js');
    const {getTrackDef}=await import('./live/src/data/tracks.js');
    const track=createTrackModel(getTrackDef('${id}'));track.puddles.length=0;
    const canvas=document.createElement('canvas');canvas.width=3660;canvas.height=2960;
    const c=canvas.getContext('2d');c.translate(530,530);createTrackRenderer(track).draw(c,'sunny');
    function quad(s,t,a,b,color){
      c.fillStyle=color;c.beginPath();
      for(const [u,v] of [[s,a],[s,b],[t,b],[t,a]]){
        const pt=track.sampleAtS(u,v);c.lineTo(pt.x,pt.y);
      }
      c.closePath();c.fill();
    }
    const pit=track.pitLane, half=track.width/2;
    for(let s=pit.start-track.totalLength;s<pit.end;s+=6){
      quad(s,s+6,half-2,pit.d+20,'#354450');
      quad(s,s+6,pit.d+18,pit.d+20,'#a3d2d6');
    }
    for(let i=0;i<4;i++){
      const s=-246+i*46;
      quad(s,s+35,pit.d-11,pit.d+14,'#59717b');
      quad(s,s+1.5,pit.d-11,pit.d+14,'#ffd977');
    }
    for(let i=0;i<16;i++)for(let j=0;j<4;j++)
      quad(j*9-18,j*9-9,-half+i*track.width/16,-half+(i+1)*track.width/16,(i+j)%2?'#101621':'#f5f6eb');
    for(const turn of track.corners){
      const q=track.sampleAtS(turn.s,Math.sign(turn.d)*(half+1));
      c.fillStyle='#72ff96';c.beginPath();c.arc(q.x,q.y,3,0,Math.PI*2);c.fill();
    }
  `);
  await bake('chassis',`
    const {CARS}=await import('./src/data/cars.js');
    const {drawCarSilhouette}=await import('./src/render/carSilhouettes.js');
    const canvas=document.createElement('canvas');canvas.width=216*CARS.length;canvas.height=136;
    const c=canvas.getContext('2d');
    CARS.forEach((car,i)=>{c.save();c.translate(216*i+108,68);c.scale(2,2);drawCarSilhouette(c,car);c.restore()})
  `);
}finally{await chrome?.close();await rm(snapshot,{recursive:true,force:true});}
