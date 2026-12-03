import * as T from '../../vendor/three.module.min.js';
import { meshAsset,preloadModel } from './meshAssets3d.js';
import { setPaintReflection } from './carMeshes3d.js';

export const preloadTrackWorld=id=>preloadModel(id);
export function createTrackWorld(scene,track){
  const {id}=track, city=id==='night_city', desert=id==='desert_offroad', art=meshAsset(id);
  const sky=art.panorama('sky'),reflection=art.panorama('reflection');
  const root=art.model(id,reflection);
  scene.add(root);scene.background=sky;setPaintReflection(reflection);
  scene.fog=new T.Fog(city?0x766989:desert?0xf0af83:0x86a6b1,city?360:490,city?2300:3000);
  const sun=new T.DirectionalLight(desert?0xffe0aa:city?0xf5eaff:0xffe6c6,1.65);
  sun.position.set(-500,680,390);root.add(sun);
  const hemi=new T.HemisphereLight(city?0xcce8ff:0xdeefff,desert?0xad735a:0x6e8298,1.5);root.add(hemi);
  const lamps=Array.from({length:5},(_,i)=>{
    const d=(i-2)*8.6,s=-10.1,p=track.sampleAtS(s,d);
    const m=new T.Mesh(new T.SphereGeometry(2.05,8,6),new T.MeshBasicMaterial());
    m.position.set(p.x,track.groundZ(s,d)+43.45,p.y);root.add(m);return m;
  });
  function update(engine) {
    const grid=engine.phase==='countdown',count=grid?engine.getHudSnapshot().launchLights:5;
    for(let i=0;i<5;i++)lamps[i].material.color.set(i<count?(grid?0xff3f27:0x4ef9a6):0x402d36);
    const night=engine.weather==='night',rain=engine.weather==='rain';
    sun.intensity=desert?(night?1.18:2.05):(rain?1.25:1.65);hemi.intensity=night?1.32:1.56;
    scene.backgroundIntensity=night&&!city?.52:rain?.85:1;
  }
  function dispose(){
    scene.remove(root);scene.background=null;setPaintReflection(null);sky.dispose();reflection.dispose();
    root.traverse(o=>{o.geometry?.dispose();if(o.material){o.material.map?.dispose();o.material.dispose();}});
  }
  return {update,dispose};
}
