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
  studio.toneMapping=T.ACESFilmicToneMapping;studio.toneMappingExposure=1.08;
  studio.shadowMap.enabled = true;
  studio.shadowMap.type = T.PCFSoftShadowMap;
  const scene = new T.Scene();
  const lightBox = document.createElement('canvas');
  lightBox.width=1024;lightBox.height=512;
  const ctx=lightBox.getContext('2d'), wall=ctx.createLinearGradient(0,0,0,512);
  for(const [p,c] of [[0,'#7587ad'],[.38,'#374257'],[.51,'#161d28'],[.67,'#aeb5bf'],[.79,'#273447'],[1,'#1b1f24']])wall.addColorStop(p,c);
  ctx.fillStyle=wall;ctx.fillRect(0,0,1024,512);
  for(const [x,y,w,h] of [[44,128,160,38],[260,94,260,28],[580,175,290,14],[650,85,120,78],[900,115,96,55]]){
    ctx.fillStyle='#fff9e8';ctx.fillRect(x,y,w,h);
  }
  const env=new T.CanvasTexture(lightBox);env.mapping=T.EquirectangularReflectionMapping;env.colorSpace=T.SRGBColorSpace;scene.environment=env;
  const camera = new T.OrthographicCamera(-35,35,35*height/width,-35*height/width,0.1,180);
  camera.position.set(41,23.5,43);
  camera.lookAt(0,6,0);
  scene.add(new T.HemisphereLight(0xffffff,0x879ab4,1.28));
  const sun = new T.DirectionalLight(0xfff1dc,3.2);
  sun.position.set(-20,45,35);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera,{left:-40,right:40,top:40,bottom:-40});
  sun.shadow.mapSize.set(1024,1024);sun.shadow.bias = -0.0004;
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
  studio.dispose();env.dispose();
  const {createTrackModel}=await import('/src/sim/trackModel.js');
  const {circuitProjection}=await import('/src/render/minimapRenderer.js');
  function drawCircuitPlan(ctx,track,x){
    const {scale,ox,oy}=circuitProjection(track);
    ctx.save();ctx.translate(x+ox,oy);ctx.scale(scale,scale);
    ctx.beginPath();for(const p of track.points)ctx.lineTo(p.x,p.y);ctx.closePath();ctx.lineJoin='round';
    ctx.strokeStyle=track.palette.curbA;ctx.lineWidth=152;ctx.stroke();
    ctx.strokeStyle=track.palette.road;ctx.lineWidth=85;ctx.stroke();ctx.restore();
    const start=track.points[0],sx=x+ox+start.x*scale,sy=oy+start.y*scale;
    ctx.fillStyle='#101922';ctx.fillRect(sx-1,sy-15,14,11);ctx.fillRect(sx-1,sy-15,2,15);
    for(let row=0;row<3;row++)for(let col=0;col<4;col++){
      ctx.fillStyle=(row+col)%2?'#101922':'#fffceb';
      ctx.fillRect(sx+col*3,sy-14+row*3,3,3);
    }
  }
  const {TRACKS}=await import('/src/data/tracks.js');
  sheet.width=300*TRACKS.length;sheet.height=162;
  TRACKS.forEach((track,i)=>drawCircuitPlan(sheet.getContext('2d'),createTrackModel(track),i*300));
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
