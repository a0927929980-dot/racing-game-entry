// The tactical camera uses the original v2 hand-drawn landscapes and six silhouettes.
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openChrome } from '../../tests/offlineChrome.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url)), snapshot=await mkdtemp(join(tmpdir(),'apex-v2-art-'));
let chrome;
try {
  const archive=execFileSync('git',['archive','2e357dd5e6d5d5615f9f0de2378b920bf28b92d5','game'],{cwd:root});
  execFileSync('tar',['-xf','-','-C',snapshot],{input:archive});
  chrome=await openChrome(join(snapshot,'game'));await chrome.navigate();await chrome.waitFor('!!window.__gameState');
  async function bake(id,source){
    const data=await chrome.evaluate('(async()=>{'+source+";return canvas.toDataURL('image/webp',.93).split(',')[1]})()");
    await writeFile(join(root,'game/art',id+'.webp'),Buffer.from(data,'base64'));
  }
  for(const id of ['night_city','desert_offroad','rainy_mountain'])await bake(id,`
    const {createTrackRenderer}=await import('./src/render/trackRenderer.js');
    const {createTrackModel}=await import('./src/sim/trackModel.js');
    const {getTrackDef}=await import('./src/data/tracks.js');
    const track=createTrackModel(getTrackDef('${id}'));track.puddles.length=0;
    const canvas=document.createElement('canvas');canvas.width=3660;canvas.height=2960;
    const c=canvas.getContext('2d');c.translate(530,530);createTrackRenderer(track).draw(c,'sunny')
  `);
  await bake('chassis',`
    const {CARS}=await import('./src/data/cars.js');
    const {drawCarSilhouette}=await import('./src/render/carSilhouettes.js');
    const canvas=document.createElement('canvas');canvas.width=216*CARS.length;canvas.height=136;
    const c=canvas.getContext('2d');
    CARS.forEach((car,i)=>{c.save();c.translate(216*i+108,68);c.scale(2,2);drawCarSilhouette(c,car);c.restore()})
  `);
}finally{await chrome?.close();await rm(snapshot,{recursive:true,force:true});}
