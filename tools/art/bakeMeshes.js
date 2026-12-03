import * as T from '../../game/vendor/three.module.min.js';
import { CARS } from '../../game/src/data/cars.js';
import { getTrackDef } from '../../game/src/data/tracks.js';
import { createTrackModel } from '../../game/src/sim/trackModel.js';
import { createTrackWorld } from './sculptTrack.js';
import { createCarMesh } from './sculptCars.js';

function panorama(renderer,scene,position,width) {
  const n=renderer.domElement.width, c=document.createElement('canvas');c.width=c.height=n;
  const ctx=c.getContext('2d',{willReadFrequently:true});
  const cam=new T.PerspectiveCamera(90,1,.8,8600), views=[];
  cam.position.copy(position);
  for(const axis of [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]]){
    const look=new T.Vector3(...axis),up=new T.Vector3(0,1,0);
    if(axis[1])up.set(0,0,axis[1]>0?-1:1);
    cam.up.copy(up);cam.lookAt(position.clone().add(look));
    renderer.render(scene,cam);ctx.drawImage(renderer.domElement,0,0);
    views.push({right:look.clone().cross(up),up,look,pixels:ctx.getImageData(0,0,n,n).data});
  }
  c.width=width;c.height=width/2;const img=ctx.createImageData(width,c.height),v=new T.Vector3();
  for(let y=0;y<c.height;y++)for(let x=0;x<width;x++){
    const lat=(.5-(y+.5)/c.height)*Math.PI,lon=((x+.5)/width-.5)*2*Math.PI;
    v.set(Math.cos(lat)*Math.cos(lon),Math.sin(lat),Math.cos(lat)*Math.sin(lon));
    const dx=Math.abs(v.x),dy=Math.abs(v.y),dz=Math.abs(v.z);
    const face=views[dx>dy&&dx>dz?(v.x>0?0:1):dy>dz?(v.y>0?2:3):(v.z>0?4:5)];
    const dist=v.dot(face.look),sx=Math.max(0,Math.min(n-1,Math.floor((1+v.dot(face.right)/dist)*n/2))),
      sy=Math.max(0,Math.min(n-1,Math.floor((1-v.dot(face.up)/dist)*n/2)));
    const k=(x+y*width)*4,j=(sx+sy*n)*4;
    for(let i=0;i<4;i++)img.data[k+i]=face.pixels[j+i];
  }
  ctx.putImageData(img,0,0);return c;
}

class SceneFile {
  constructor(){
    this.doc={asset:{version:'2.0',generator:'Apex Horizon circuit foundry'},scene:0,scenes:[{nodes:[]}],
      nodes:[],meshes:[],materials:[],buffers:[],bufferViews:[],accessors:[],textures:[],images:[],samplers:[{magFilter:9729,minFilter:9987,wrapS:10497,wrapT:10497}],extras:{}};
    this.parts=[];this.size=0;this.materials=new Map();
  }
  buffer(bytes,target) {
    const view={buffer:0,byteOffset:this.size,byteLength:bytes.byteLength};
    if(target)view.target=target;
    this.parts.push(bytes);this.size+=bytes.byteLength;
    const pad=(4-this.size%4)%4;
    if(pad){this.parts.push(new Uint8Array(pad));this.size+=pad;}
    return this.doc.bufferViews.push(view)-1;
  }
  accessor(attr,key){
    const a=attr.array;
    const accessor={type:['','SCALAR','VEC2','VEC3','VEC4'][attr.itemSize],componentType:a instanceof Float32Array?5126:a instanceof Uint32Array?5125:5123,
      bufferView:this.buffer(new Uint8Array(a.buffer,a.byteOffset,a.byteLength),key==='index'?34963:34962),count:attr.count};
    if(key==='position'){
      accessor.min=[Infinity,Infinity,Infinity];accessor.max=[-Infinity,-Infinity,-Infinity];
      for(let i=0;i<a.length;i++) {const j=i%3;accessor.min[j]=Math.min(accessor.min[j],a[i]);accessor.max[j]=Math.max(accessor.max[j],a[i]);}
    }
    return this.doc.accessors.push(accessor)-1;
  }
  image(c,format,flip){
    if(flip) {
      const mirror=document.createElement('canvas');mirror.width=c.width;mirror.height=c.height;
      const ctx=mirror.getContext('2d');ctx.translate(0,c.height);ctx.scale(1,-1);ctx.drawImage(c,0,0);c=mirror;
    }
    const bytes=Uint8Array.fromBase64(c.toDataURL(format,.94).split(',')[1]);
    return this.doc.images.push({mimeType:format,bufferView:this.buffer(bytes)})-1;
  }
  material(m) {
    if(this.materials.has(m))return this.materials.get(m);
    const pbr={baseColorFactor:[1,1,1,1],metallicFactor:0,roughnessFactor:m.isMeshPhongMaterial?.36:.88};
    if(m.map) pbr.baseColorTexture={index:this.doc.textures.push({sampler:0,source:this.image(m.map.image,'image/png',true)})-1};
    const out={doubleSided:m.side===T.DoubleSide,pbrMetallicRoughness:pbr,alphaMode:m.transparent?'BLEND':'OPAQUE',
      extras:{type:m.type,shininess:m.shininess,specular:m.specular?.getHex(),additive:m.blending===T.AdditiveBlending,depthWrite:m.depthWrite}};
    if(m.isMeshBasicMaterial){out.extensions={KHR_materials_unlit:{}};this.doc.extensionsUsed=['KHR_materials_unlit'];}
    const index=this.doc.materials.push(out)-1;this.materials.set(m,index);return index;
  }
  mesh(name,group) {
    const primitives=[];
    group.traverse(m=>{
      if(!m.isMesh||!m.material.vertexColors||m.material.isShaderMaterial)return;
      const g=m.geometry,attributes={};
      for(const [key,semantic] of [['position','POSITION'],['normal','NORMAL'],['uv','TEXCOORD_0'],['color','COLOR_0']])
        if(g.attributes[key])attributes[semantic]=this.accessor(g.attributes[key],key);
      primitives.push({attributes,indices:this.accessor(g.index,'index'),material:this.material(m.material)});
    });
    const mesh=this.doc.meshes.push({name,primitives})-1;
    this.doc.scenes[0].nodes.push(this.doc.nodes.push({mesh,name})-1);
  }
  finish(){
    this.doc.buffers=[{byteLength:this.size}];
    const json=new TextEncoder().encode(JSON.stringify(this.doc));
    const jsonBytes=(json.length+3)&~3, binOffset=28+jsonBytes;
    const bytes=new Uint8Array(binOffset+this.size),headers=new DataView(bytes.buffer);
    for(const [i,v] of [[0,0x46546c67],[4,2],[8,bytes.length],[12,jsonBytes],[16,0x4e4f534a],[20+jsonBytes,this.size],[24+jsonBytes,0x004e4942]]) headers.setUint32(i,v,true);
    bytes.fill(32,20,20+jsonBytes);bytes.set(json,20);
    let offset=binOffset;
    for(const part of this.parts){bytes.set(part,offset);offset+=part.length;}
    return bytes.toBase64();
  }
}
export function bakeScene(id) {
  const glb=new SceneFile();
  if(id==='cars')for(const car of CARS)glb.mesh(car.id,createCarMesh(car.id));
  else {
    const track=createTrackModel(getTrackDef(id)),scene=new T.Scene(),world=createTrackWorld(scene,track);
    world.update({phase:'racing',weather:track.defaultWeather});
    glb.mesh(id,scene);
    const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});renderer.setSize(512,512,false);
    const s=id==='rainy_mountain'?track.rampS-140:-144, p=track.sampleAtS(s);
    const pos=new T.Vector3(p.x,track.groundZ(s)+19,p.y);
    scene.traverse(o=>{if(o.material?.name==='circuit-marking')o.visible=false;});
    const mirror=panorama(renderer,scene,pos,1024);
    // Broad highlights keep the averaged environment appropriate at any point on the lap.
    const filtered=document.createElement('canvas');filtered.width=1024;filtered.height=512;
    const brush=filtered.getContext('2d');brush.filter='blur(3px)';brush.drawImage(mirror,-4,-4,1032,520);
    glb.doc.extras.reflection=glb.image(filtered,'image/jpeg',true);
    scene.traverse(o=>{if(o.isMesh && o.renderOrder!==-9)o.visible=false;});
    glb.doc.extras.sky=glb.image(panorama(renderer,scene,new T.Vector3(1250,0,900),2048),'image/jpeg',true);
    world.dispose();renderer.dispose();renderer.forceContextLoss();
  }
  return glb.finish();
}
