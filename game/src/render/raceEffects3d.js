import * as T from '../../vendor/three.module.min.js';

const glow = (color,opacity=1) => new T.MeshBasicMaterial({color,transparent:true,opacity,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending});
function mesh(parent,geometry,material,x,y,z) {
  const m = new T.Mesh(geometry,material); m.position.set(x,y,z); parent.add(m); return m;
}
function segmentBatch(parent,count) {
  const positions = new Float32Array(count*6), colors = new Float32Array(count*6);
  const g = new T.BufferGeometry(), pos = new T.BufferAttribute(positions,3).setUsage(T.DynamicDrawUsage);
  g.setAttribute('position',pos); g.setAttribute('color',new T.BufferAttribute(colors,3).setUsage(T.DynamicDrawUsage));
  const obj=new T.LineSegments(g,new T.LineBasicMaterial({vertexColors:true,transparent:true,opacity:.88,depthWrite:false,blending:T.AdditiveBlending}));
  obj.frustumCulled=false; parent.add(obj);
  let n=0;
  return {clear(){n=0;}, line(x,y,z,dx,dy,dz,r,g,b){
    if(n>=count) return;
    positions.set([x,y,z,x+dx,y+dy,z+dz],n*6);
    colors.set([r*.65,g*.55,b*.55,r,g,b],n*6); n++;
  }, finish(){g.setDrawRange(0,n*2); pos.needsUpdate=true; g.attributes.color.needsUpdate=true;}};
}
function skidmarks(scene) {
  const slots=900, vertices=new Float32Array(slots*18), g=new T.BufferGeometry(), old=new Map();
  g.setAttribute('position',new T.BufferAttribute(vertices,3).setUsage(T.DynamicDrawUsage));
  const marks=mesh(scene,g,new T.MeshBasicMaterial({color:0x11131c,transparent:true,opacity:.68,depthWrite:false,side:T.DoubleSide}),0,0,0);
  marks.frustumCulled=false;
  let index=0;
  return (track,c) => {
    if(!c.drifting || c.airborne) {old.delete(c.id);return;}
    const a=c.angle+c.visualSlipAngle, cos=Math.cos(a), sin=Math.sin(a);
    const last=old.get(c.id);
    if(last && Math.hypot(last.x-c.x,last.y-c.y)<3) return;
    const edges=[-10.5,-7.7,7.7,10.5].map(d=>[c.x-15*cos-d*sin,track.groundZ(c.s-15,c.d+d)+.65,c.y-15*sin+d*cos]);
    if(last && Math.hypot(last.x-c.x,last.y-c.y)<65) {
      for(const i of [0,2]) {
        const segment=[last.edges[i],edges[i],edges[i+1],last.edges[i],edges[i+1],last.edges[i+1]];
        segment.forEach((point,j)=>vertices.set(point,(index%slots)*18+j*3)); index++;
      }
      g.setDrawRange(0,Math.min(index,slots)*6); g.attributes.position.needsUpdate=true;
    } else if(!index) g.setDrawRange(0,0);
    old.set(c.id,{x:c.x,y:c.y,edges});
  };
}
const cone=new T.ConeGeometry(1,1,10,1,true), ball=new T.IcosahedronGeometry(1,2);
const jetMat=glow(0x008eff,.73), coreMat=glow(0xadffff,.94), popMat=glow(0xff8431);
const beamMat=glow(0xb3dbff,.055);
const shieldMat=new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{},vertexShader:
  'varying vec3 n,v,p; void main(){vec4 q=modelViewMatrix*vec4(position,1.);v=-q.xyz;n=normalMatrix*normal;p=position;gl_Position=projectionMatrix*q;}',
  fragmentShader:'varying vec3 n,v,p; void main(){float rim=pow(1.-abs(dot(normalize(n),normalize(v))),1.7);float grid=step(.958,cos(p.y*50.));gl_FragColor=vec4(.12,.84,1.,.035+.7*rim+.08*grid);}'});
function coneAlong(parent,mat,x,y,z,radius,length,forward) {
  const m=mesh(parent,cone,mat,x,y,z); m.rotation.x=forward?Math.PI/2:-Math.PI/2; m.scale.set(radius,length,radius); return m;
}
function draftRibbons(body) {
  const vertices=[];
  for(const side of [-1,1])for(let i=0;i<32;i++){
    for(const [j,edge] of [[i,-1],[i,1],[i+1,1],[i,-1],[i+1,1],[i+1,-1]])vertices.push(side,j/32,edge);
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  const m=new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,
    uniforms:{time:{value:0},charge:{value:0}},vertexShader:
    'uniform float time,charge;varying float fade,edge;void main(){float u=position.y,a=u*7.-time*7.;fade=sin(3.14159*u)*charge;edge=position.z;vec3 p=vec3(position.x*(18.+sin(a)*5.),8.+cos(a)*6.+edge*(.45+fade),-28.+u*112.);gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}',
    fragmentShader:'varying float fade,edge;void main(){gl_FragColor=vec4(.015,.44,1.,fade*(1.-.65*abs(edge)));}'});
  const ribbons=mesh(body,g,m,0,0,0);ribbons.frustumCulled=false;
  return (charge,t)=>{ribbons.visible=charge>.08;m.uniforms.charge.value=charge;m.uniforms.time.value=t;};
}
export function carEffects(body,player) {
  const draft=player?draftRibbons(body):null;
  const jets=new T.Group(), lights=new T.Group(); body.add(jets,lights);
  for(const x of [-6.5,6.5]) {
    coneAlong(jets,jetMat,x,4,-32,3.1,24,false);
    coneAlong(jets,coreMat,x,4,-25,1.85,12,false);
    coneAlong(jets,coreMat,x,4,-35,1.1,7,false);
    coneAlong(lights,beamMat,x,3.8,47,8,60,false);
  }
  const shield=mesh(body,ball,shieldMat,0,6,0); shield.scale.set(18,14,28);
  return (c,weather,t)=>{
    draft?.(c.draftCharge,t);
    const boost=c.nitroActive || c.boostTimer>0 || c.miniTurboTimer>0;
    jets.visible=boost || c.shiftPop>0;
    if(jets.visible) {
      jets.scale.z=.91+.08*Math.sin(t*45+c.gridIndex);
      for(const m of [jets.children[0],jets.children[3]]) if(m) m.material=boost?jetMat:popMat;
    }
    lights.visible=weather!=='sunny'; shield.visible=c.shieldTimer>0;
  };
}
function dust(scene) {
  const size=240, coords=new Float32Array(size*3), ages=new Float32Array(size).fill(2);
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.BufferAttribute(coords,3).setUsage(T.DynamicDrawUsage));
  g.setAttribute('age',new T.BufferAttribute(ages,1).setUsage(T.DynamicDrawUsage));
  const mat=new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{tint:{value:new T.Color()}},
    vertexShader:'attribute float age; varying float life; void main(){life=age;vec4 q=modelViewMatrix*vec4(position,1.);q.y+=age*13.;gl_Position=projectionMatrix*q;gl_PointSize=clamp((4.+age*15.)*600./max(1.,-q.z),1.,110.);}',
    fragmentShader:'uniform vec3 tint;varying float life;void main(){float d=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(tint,(1.-smoothstep(.05,1.,d))*max(0.,1.-life)*.30);}'});
  const points=new T.Points(g,mat); points.frustumCulled=false;points.layers.set(1);scene.add(points);
  let cursor=0;
  return (engine,dt)=>{
    mat.uniforms.tint.value.set(engine.trackModel.id==='desert_offroad'?0xe8ad78:0xb1c6db);
    for(let j=0;j<size;j++) ages[j]+=dt;
    for(const c of engine.racers) if(c.drifting || (engine.trackModel.id==='desert_offroad' && c.speed>150)){
      for(const d of [-9,9]) {
        const i=cursor++%size;
        coords.set([c.x-17*Math.cos(c.angle)-d*Math.sin(c.angle),c.z+2,c.y-17*Math.sin(c.angle)+d*Math.cos(c.angle)],i*3); ages[i]=0;
      }
    }
    g.attributes.position.needsUpdate=g.attributes.age.needsUpdate=true;
  };
}
export function raceEffects(scene,track) {
  const streaks=segmentBatch(scene,1700), skid=skidmarks(scene), smoke=dust(scene);
  const objects=new Map(), oct=new T.OctahedronGeometry(8), tire=new T.CylinderGeometry(1,1,1,24);
  const rocket=new T.ConeGeometry(3.3,19,8);rocket.rotateX(Math.PI/2);
  const torus=new T.TorusGeometry(1,.025,6,52);torus.rotateX(Math.PI/2);
  const pickupCanvas=document.createElement('canvas');pickupCanvas.width=pickupCanvas.height=64;
  const ctx=pickupCanvas.getContext('2d');ctx.fillStyle='#075269';ctx.fillRect(0,0,64,64);
  ctx.strokeStyle='#91ffff';ctx.lineWidth=6;ctx.strokeRect(3,3,58,58);ctx.fillStyle='#f0ffcd';ctx.font='bold 47px sans-serif';ctx.textAlign='center';ctx.fillText('?',32,49);
  const tex=new T.CanvasTexture(pickupCanvas);tex.colorSpace=T.SRGBColorSpace;
  const cube=new T.BoxGeometry(12,12,12), boxMat=new T.MeshBasicMaterial({map:tex}), metal=glow(0xffad34), ringMat=glow(0x63edff), pulse=glow(0xa62bff);
  const oil=new T.MeshBasicMaterial({color:0x21172e});
  function prop(entity,geom,mat,y) {
    let m=objects.get(entity);
    if(!m){m=mesh(scene,geom,mat,entity.x,y,entity.y);objects.set(entity,m);}
    m.visible=true; m.position.set(entity.x,y,entity.y);return m;
  }
  const ground=(o)=>{const p=Number.isFinite(o.s)?o:track.project(o.x,o.y);return track.groundZ(p.s,p.d);};
  const confetti=new T.InstancedMesh(new T.PlaneGeometry(1.8,3.9),new T.MeshBasicMaterial({side:T.DoubleSide}),220);
  const paper=new T.Object3D(), palette=[0xf9c222,0xf64c47,0x26daff,0xf3fbff,0x73ec9a];
  for(let i=0;i<confetti.count;i++)confetti.setColorAt(i,new T.Color(palette[i%5]));
  scene.add(confetti);confetti.frustumCulled=false;
  function advance(engine,dt) {
    for(const c of engine.racers) skid(track,c);
    smoke(engine,dt);
  }
  function update(engine,t,finish) {
    const p=engine.playerCar, powers=engine.powerups;
    for(const m of objects.values()) m.visible=false;
    for(const b of powers.boxes) if(b.active && !finish) {
      const m=prop(b,cube,boxMat,ground(b)+11+Math.sin(t*3+b.id));m.rotation.set(.16,t+b.id,.22);
    }
    for(const h of powers.hazards) {
      const m=prop(h,h.type==='oil'?tire:oct,h.type==='oil'?oil:metal,ground(h)+1.5);
      if(h.type==='oil') m.scale.set(h.radius,1,h.radius*.75); else m.scale.set(.8,.58,1);
    }
    for(const b of powers.projectiles) {
      const m=prop(b,rocket,metal,ground(b)+9); m.rotation.y=Math.PI/2-b.angle;
    }
    for(const f of powers.fxEvents) {
      const m=prop(f,torus,f.type==='emp'?pulse:ringMat,ground(f)+3);m.scale.setScalar(Math.max(1,f.radius*(1-f.timer/f.maxTimer)));
    }
    for(const [o,m] of objects) if(!m.visible && !powers.boxes.includes(o)) {scene.remove(m);objects.delete(o);}
    streaks.clear();
    for(const f of powers.fxEvents) if(f.type==='emp'){
      for(const c of engine.racers) {
        if(!c.slowTimer || Math.hypot(c.x-f.x,c.y-f.y)>f.radius)continue;
        const y=ground(f)+6,dx=(c.x-f.x)/9,dz=(c.y-f.y)/9;
        for(let i=0;i<9;i++){
          const wave=k=>4*Math.sin(k*11+t*39)+k*(c.z+5-y)/9;
          streaks.line(f.x+i*dx,y+wave(i),f.y+i*dz,dx,wave(i+1)-wave(i),dz,.54,.04,1);
        }
      }
    }
    for(const b of powers.projectiles) {
      const y=ground(b)+9,cs=Math.cos(b.angle),sn=Math.sin(b.angle);
      for(let j=0;j<8;j++) streaks.line(b.x-cs*(8+j),y+.7*Math.sin(j+t*9),b.y-sn*(8+j),-cs*(11+j),.25,-sn*(11+j),1,.22,.018);
    }
    for(const c of engine.racers) {
      const a=c.angle+(c.visualSlipAngle||0), dx=Math.cos(a), dz=Math.sin(a);
      const stroke=(u,y,v,du,dy,dv,r,g,b)=>streaks.line(c.x+dx*u-dz*v,c.z+y,c.y+dz*u+dx*v,dx*du-dz*dv,dy,dz*du+dx*dv,r,g,b);
      if(!finish && (c.drifting || c.contactTimer>0 || c.wallHitTimer>0)) {
        const scrape=c.wallHitTimer>0 || c.contactTimer>0;
        const count=scrape?90:68;
        for(let j=0;j<count;j++){
          const life=(t*(1.7+j%6*.16)+j*.618)%1, side=scrape?(Math.sign(c.d)||1):j%2?1:-1;
          const vy=6+j%13;
          stroke(-14-life*(15+j%37),2+Math.max(0,life*(vy-9*life)),side*(9+life*(5+j%13)),
            -2-life*4,.5-life*1.7,side*(1+j%4)*.7,1,j%5===0?.65:.13,c.driftTier>=2 && j%3===0?.64:.012);
        }
      }
      if(!finish && c.isPlayer && (c.nitroActive || c.speed>570)) for(let j=0;j<35;j++){
        const u=((j*31-t*260)%150+150)%150-35, side=j%2?1:-1;
        stroke(u,5+j%6*4,side*(36+j%15*2),-8-j%8,0,side*.85,.28,.63,.84);
      }
    }
    if(engine.weather==='rain') for(let i=0;i<530;i++) {
      const x=p.x+((i*73.15)%490)-245, z=p.y+((i*53.36)%490)-245, y=(271+i*59.97-(t*190)%256)%256;
      streaks.line(x,p.z+y,z,1.7,-6,1,.33,.53,.67);
    }
    confetti.visible=finish;
    if(finish) {
      const line=track.points[0];
      for(let i=0;i<confetti.count;i++){
        const a=i*2.399, r=14+Math.sqrt(i)*7.5;
        paper.position.set(line.x+r*Math.cos(a),track.groundZ(0)+(i*23.83+t*6)%61+6,line.y+r*Math.sin(a));
        paper.rotation.set(a+t*.6,2*a+t,a*.5);paper.updateMatrix();confetti.setMatrixAt(i,paper.matrix);
      }
      confetti.instanceMatrix.needsUpdate=true;
    }
    streaks.finish();
  }
  return {advance,update};
}
