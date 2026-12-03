import * as T from '../../vendor/three.module.min.js';
import { meshAsset,preloadModel } from './meshAssets3d.js';

export const preloadTrackWorld=id=>preloadModel(id);
export function createTrackWorld(scene,track){
  const {id}=track, city=id==='night_city', desert=id==='desert_offroad', art=meshAsset(id);
  const sky=art.panorama('sky'),reflection=art.panorama('reflection'),probe=art.radiance();
  const root=art.model(id,reflection),road=root.children.find(m=>m.material.isMeshPhongMaterial).material;
  scene.add(root);scene.background=sky;scene.environment=probe;
  scene.fog=new T.Fog(city?0x766989:desert?0xf0af83:0x86a6b1,city?360:490,city?2300:3000);
  const sun=new T.DirectionalLight(desert?0xffe0aa:city?0xf5eaff:0xffe6c6,1.65);
  sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);
  Object.assign(sun.shadow.camera,{left:-245,right:245,top:245,bottom:-245,near:5,far:1450});
  sun.shadow.normalBias=.18;sun.shadow.bias=-.00015;root.add(sun,sun.target);
  const hemi=new T.HemisphereLight(city?0xcce8ff:0xdeefff,desert?0xad735a:0x6e8298,1.5);root.add(hemi);
  const lamps=Array.from({length:5},(_,i)=>{
    const d=(i-2)*8.6,s=-10.1,p=track.sampleAtS(s,d);
    const m=new T.Mesh(new T.SphereGeometry(2.05,8,6),new T.MeshBasicMaterial());
    m.position.set(p.x,track.groundZ(s,d)+(city?66.55:55.55),p.y);root.add(m);return m;
  });
  const sunOffset=new T.Vector3(-385,530,-235);
  function update(engine) {
    const grid=engine.phase==='countdown',count=grid?engine.getHudSnapshot().launchLights:5;
    for(let i=0;i<5;i++)lamps[i].material.color.set(i<count?(grid?0xff3f27:0x4ef9a6):0x402d36);
    const p=engine.playerCar, night=engine.nightness??+(engine.weather==='night'), rain=engine.wetness??+(engine.weather==='rain');
    const center=track.sampleAtS(p.s+62,p.d*.55);
    sun.target.position.set(center.x,p.z,center.y);
    sun.position.copy(sun.target.position).add(sunOffset);
    sun.intensity=(desert?3.4:3.0)-rain*.8-night*.35;hemi.intensity=1.05+rain*.35-night*.12;
    scene.backgroundIntensity=1.08-night*(city?.16:.65)-rain*.31;
    scene.fog.far=(city?2200:3650)*(1-rain*.24);
    road.reflectivity=(desert?.012:.045)+rain*.11;road.shininess=38+rain*64;

  }
  function dispose(){
    scene.remove(root);scene.background=scene.environment=null;sun.shadow.dispose();sky.dispose();reflection.dispose();probe.dispose();
    root.traverse(o=>{o.geometry?.dispose();if(o.material){o.material.map?.dispose();o.material.dispose();}});
  }
  return {update,dispose};
}
