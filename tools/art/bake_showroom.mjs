// Photograph the six playable meshes in a local WebGL lighting studio.
import { writeFile, mkdtemp, symlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openChrome } from '../../tests/offlineChrome.mjs';

async function photographCars() {
  const T = await import('/vendor/three.module.min.js');
  const {createCarMesh,preloadCars} = await import('/src/render/carMeshes3d.js');
  await preloadCars?.();
  const {CARS} = await import('/src/data/cars.js');
  const width=560, height=232;
  const sheet=document.createElement('canvas');
  sheet.width=width*CARS.length; sheet.height=height;
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('webgl2',{alpha:true,antialias:true});
  if (!context) return;
  const studio = new T.WebGLRenderer({canvas,context});
  studio.setSize(width,height,false);
  studio.setClearColor(0,0);
  studio.shadowMap.enabled = true;
  studio.shadowMap.type = T.PCFSoftShadowMap;
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-35,35,35*height/width,-35*height/width,0.1,180);
  camera.position.set(48,24,37);
  camera.lookAt(0,6,0);
  scene.add(new T.HemisphereLight(0xffffff,0xa2b4c0,1.8));
  const sun = new T.DirectionalLight(0xfff1dc,2.1);
  sun.position.set(-20,45,35);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera,{left:-40,right:40,top:40,bottom:-40});
  sun.shadow.bias = -0.001;
  scene.add(sun);
  const floor = new T.Mesh(new T.PlaneGeometry(160,160),new T.ShadowMaterial({opacity:0.27}));
  floor.rotation.x = -Math.PI/2;
  floor.position.y = -0.25;
  floor.receiveShadow = true;
  scene.add(floor);
  for (const car of CARS) {
    const model = createCarMesh(car.id);
    model.traverse(m => { if (m.isMesh) m.castShadow = true; });
    scene.add(model);
    studio.render(scene,camera);
    sheet.getContext('2d').drawImage(canvas,CARS.indexOf(car)*width,0);
    scene.remove(model);
    model.traverse(m=>m.geometry?.dispose());
  }
  const image=sheet.toDataURL('image/webp',0.95);
  studio.dispose();
  const {createTrackModel}=await import('/src/sim/trackModel.js');
  const {drawCircuitPlan}=await import('/src/render/minimapRenderer.js');
  const {TRACKS}=await import('/src/data/tracks.js');
  sheet.width=300*TRACKS.length;sheet.height=162;
  TRACKS.forEach((track,i)=>drawCircuitPlan(sheet.getContext('2d'),createTrackModel(track),i*300,0,300,162));
  return {showroom:image.split(',')[1],circuits:sheet.toDataURL('image/webp',0.98).split(',')[1]};
}

const studio=await mkdtemp(join(tmpdir(),'apex-studio-'));
for(const dir of ['vendor','art','src']) await symlink(new URL('../../game/'+dir,import.meta.url),join(studio,dir),'dir');
await writeFile(join(studio,'index.html'), '<!doctype html><title>Studio</title><link rel="icon" href="data:,">');
const browser=await openChrome(studio);
try {
  await browser.navigate();
  await browser.waitFor('document.title==="Studio"');
  const data=await browser.evaluate('('+photographCars.toString()+')()');
  if(!data || browser.errors.length || browser.external.length) throw Error('Studio failed '+browser.errors.join('\n'));
  for(const [name,bytes] of Object.entries(data)) await writeFile(new URL('../../game/art/'+name+'.webp',import.meta.url),Buffer.from(bytes,'base64'));
} finally {await browser.close();await rm(studio,{recursive:true,force:true});}
