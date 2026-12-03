import * as T from '../../vendor/three.module.min.js';
import { createTrackWorld } from './trackWorld3d.js';
import { createCarMesh, fixture } from './carMeshes3d.js';
import { raceEffects, carEffects } from './raceEffects3d.js';
import { clamp, lerp, lerpAngle } from '../core/math.js';

export function createChaseRenderer(gl, engine) {
  const track=engine.trackModel, scene=new T.Scene(), world=createTrackWorld(scene,track);
  const camera=new T.PerspectiveCamera(58,16/9,.8,9200), mirror=new T.PerspectiveCamera(49,260/64,1,9200);
  camera.layers.enable(1);
  const rear=new T.WebGLRenderTarget(520,128,{samples:4}), glass=new T.Scene(), lens=new T.Camera();
  const pane=new T.Mesh(new T.PlaneGeometry(2,2),new T.MeshBasicMaterial({map:rear.texture,side:T.DoubleSide}));
  pane.scale.x=-1;glass.add(pane);
  const fx=raceEffects(scene,track), p=engine.playerCar, aim=new T.Vector3();
  const racerModels=engine.racers.map(c=>{
    const body=createCarMesh(c.carDefId), effects=carEffects(body,c.isPlayer);
    scene.add(body);
    return {body,effects};
  });
  const ghost=engine.mode==='time_trial'?createCarMesh(p.carDefId,{ghost:true}):null;
  if(ghost) scene.add(ghost);
  const wheel=fixture('wheel'),dash=fixture('dashboard'),strip=fixture('strip');
  wheel.position.set(0,-1.13,-1.96);dash.add(wheel,strip);scene.add(camera);camera.add(dash);
  let time=0, yaw=p.angle, camX=p.x, camY=p.y, photo, bestGrouping=-Infinity;
  const stripe=track.points[0];
  function pose(body,c) {
    const {s,d}=c.finished?track.project(c.x,c.y,c.trackIdx,true):c;
    const ground=track.groundZ(s,d), height=c.finished?ground:c.z??ground;
    body.position.set(c.x,height+.4,c.y);
    const slope=(track.groundZ(s+6,d)-track.groundZ(s-6,d))/12;
    body.rotation.set(-Math.atan(slope),Math.PI/2-c.angle-(c.visualSlipAngle||0),-track.bankAtS(s),'YXZ');
    return ground;
  }
  function advance(e,dt) {
    if(e.phase==='paused') return;
    time+=dt; fx.advance(e,dt);
    const k=1-Math.exp(-12*dt);
    const line=track.sampleAtS(p.s+16), heading=lerpAngle(line.angle,p.angle,.57);
    yaw=dt?lerpAngle(yaw,heading,k):heading;
    camX=dt?lerp(camX,p.x,k):p.x;camY=dt?lerp(camY,p.y,k):p.y;
    if(e.racers.some(c=>c.finished)){
      const grouping=e.racers.reduce((score,c)=>score+Math.exp(-Math.hypot(c.x-stripe.x,c.y-stripe.y)/75),0);
      if(grouping>bestGrouping) {bestGrouping=grouping;photo=e.racers.map(c=>({...c}));}
    }
  }
  function render(e,mode) {
    const finish=!!photo && (p.finished || e.phase==='finished'), cars=finish?photo:e.racers;
    world.update(e,time);fx.update(e,time,finish);
    cars.forEach((c,i)=>{
      const {body,effects}=racerModels[i];pose(body,c);effects(c,e.weather,time);
    });
    if(ghost) {
      ghost.visible=!!e.ghostSample;
      if(ghost.visible) {
        const g=e.ghostSample, location=track.project(g.x,g.y);
        pose(ghost,{...g,d:location.d});
      }
    }
    dash.visible=!finish && mode==='3d-cockpit';
    camera.up.set(0,1,0);
    if(finish) {
      const view=track.sampleAtS(181,-track.width*.58), focal=track.sampleAtS(18);
      camera.setViewOffset(1280,720,220,0,1280,720);
      camera.fov=61;camera.position.set(view.x,track.groundZ(181)+43,view.y);
      aim.set(focal.x,track.groundZ(0)+23,focal.y);
    }else{
      if(camera.view?.enabled) camera.clearViewOffset();
      const ground=track.groundZ(p.s,p.d), dx=Math.cos(yaw), dz=Math.sin(yaw);
      const vista=mode==='3d-vista', speed=clamp(p.speed/650,0,1);
      if(dash.visible){
        const nose=track.sampleAtS(p.s+130,p.d);
        const height=p.carDefId==='dune_ranger'?17.5:p.carDefId==='vortex_x'?9.5:13.1;
        const x=Math.cos(p.angle),z=Math.sin(p.angle);
        camera.fov=69;camera.position.set(p.x+x,p.z+height,p.y+z);
        aim.set(lerp(p.x+137*x,nose.x,.22),track.groundZ(p.s+130,p.d)-4,lerp(p.y+137*z,nose.y,.22));
        wheel.rotation.z=-p.steerAngle*2.6;
        strip.children.forEach((led,i)=>led.material.color.setScalar(p.rpm>3200+i*650?1:.065));
      }else{
        const boost=p.nitroActive || p.boostTimer>0 || p.miniTurboTimer>0;
        camera.fov=vista?56+4*speed:58+9*speed+(boost?4:0);
        const back=vista?108+40*speed:76,lift=vista?62+25*speed+9*Math.abs(p.d)/track.width:31;
        camera.position.set(p.x-dx*back,Math.max(ground+lift,p.z+lift*.91),p.y-dz*back);
        if(vista){
          const rail=track.sampleAtS(p.s-back,p.d*.52+21*speed);
          camera.position.x=lerp(camera.position.x,rail.x,.58);camera.position.z=lerp(camera.position.z,rail.y,.58);
        }
        const a=track.sampleAtS(p.s+(vista?165:115),p.d*(vista?.25:.74));
        aim.set(vista?lerp(p.x+(p.x-camera.position.x)*1.5,a.x,.63):lerp(camX+135*dx,a.x,.31),
          ground+(vista?1:9),vista?lerp(p.y+(p.y-camera.position.z)*1.5,a.y,.63):lerp(camY+135*dz,a.y,.31));
        const lean=clamp(track.sampleAtS(p.s+28).curvature*p.speed*.045,-.05,.05);
        camera.up.set(-dz*lean,1,dx*lean);
      }
    }
    camera.lookAt(aim);camera.updateProjectionMatrix();
    gl.shadowMap.needsUpdate=true;gl.setScissorTest(false);gl.setViewport(0,0,1280,720);gl.render(scene,camera);
    if(!finish) {
      const dx=Math.cos(p.angle),dz=Math.sin(p.angle);
      mirror.position.set(p.x-dx*17,p.z+13,p.y-dz*17);
      mirror.lookAt(p.x-dx*150,p.z+6,p.y-dz*150);
      const self=racerModels[e.racers.indexOf(p)].body;self.visible=false;dash.visible=false;
      gl.setRenderTarget(rear);gl.render(scene,mirror);gl.setRenderTarget(null);
      self.visible=true;
      gl.setViewport(510,640,260,64);gl.setScissor(510,640,260,64);gl.setScissorTest(true);
      gl.render(glass,lens);gl.setScissorTest(false);gl.setViewport(0,0,1280,720);
    }
  }
  function dispose() {
    world.dispose();rear.dispose();pane.material.dispose();pane.geometry.dispose();
    const geometries=new Set(), materials=new Set();
    scene.traverse(o=>{if(o.geometry)geometries.add(o.geometry);if(o.material) materials.add(o.material);});
    for(const g of geometries) g.dispose();
    for(const m of materials) {m.map?.dispose();m.dispose();}
    gl.renderLists.dispose();
  }
  return {render,advance,dispose};
}

export function openWebGL(canvas) {
  const config={antialias:true,alpha:false,powerPreference:'high-performance'};
  const context=canvas.getContext('webgl2',config);
  if(!context || context.isContextLost()) return null;
  const gl=new T.WebGLRenderer({canvas,context,...config});
  gl.toneMapping=T.ACESFilmicToneMapping;gl.toneMappingExposure=1.08;
  gl.shadowMap.enabled=true;gl.shadowMap.type=T.PCFSoftShadowMap;gl.shadowMap.autoUpdate=false;
  gl.setSize(1280,720,false);gl.setPixelRatio(1);
  return gl;
}
