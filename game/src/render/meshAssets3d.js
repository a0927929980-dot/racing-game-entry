import * as T from '../../vendor/three.module.min.js';

const assets=new Map(), requests=new Map();
async function decode(id) {
  const response=await fetch(new URL('../../art/'+id+'.glb',import.meta.url));
  if(!response.ok)throw Error('Missing circuit art '+id);
  const buffer=await response.arrayBuffer(), view=new DataView(buffer);
  const jsonSize=view.getUint32(12,true), start=28+jsonSize;
  const gltf=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,jsonSize)));
  const images=await Promise.all(gltf.images.map(image=>{
    const v=gltf.bufferViews[image.bufferView];
    return createImageBitmap(new Blob([new Uint8Array(buffer,start+v.byteOffset,v.byteLength)],{type:image.mimeType}));
  }));
  function texture(i){
    const t=new T.Texture(images[i]);t.flipY=false;t.colorSpace=T.SRGBColorSpace;
    t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=4;t.needsUpdate=true;return t;
  }
  function attribute(i){
    const a=gltf.accessors[i],b=gltf.bufferViews[a.bufferView];
    const size={SCALAR:1,VEC2:2,VEC3:3,VEC4:4}[a.type];
    const ArrayType={5126:Float32Array,5125:Uint32Array,5123:Uint16Array}[a.componentType];
    return new T.BufferAttribute(new ArrayType(buffer,start+b.byteOffset,a.count*size),size);
  }
  function model(name,envMap) {
    const root=new T.Group();
    for(const p of gltf.meshes.find(m=>m.name===name).primitives){
      const g=new T.BufferGeometry(),a=p.attributes;
      g.setIndex(attribute(p.indices));
      for(const [key,semantic] of [['position','POSITION'],['normal','NORMAL'],['color','COLOR_0'],['uv','TEXCOORD_0']])
        if(a[semantic]!==undefined)g.setAttribute(key,attribute(a[semantic]));
      const m=gltf.materials[p.material],e=m.extras,opts={vertexColors:true,side:m.doubleSided?T.DoubleSide:T.FrontSide,transparent:m.alphaMode==='BLEND',depthWrite:e.depthWrite};
      const map=m.pbrMetallicRoughness.baseColorTexture;
      if(map)opts.map=texture(gltf.textures[map.index].source);
      if(e.additive) Object.assign(opts,{blending:T.AdditiveBlending,polygonOffset:true,polygonOffsetFactor:-2});
      if(e.type==='MeshPhongMaterial'){
        Object.assign(opts,{specular:e.specular,shininess:e.shininess,flatShading:!map});
        if(envMap && e.shininess>=25) Object.assign(opts,{envMap,combine:T.MixOperation,reflectivity:map?(id==='desert_offroad'?.008:.12):.18});
      }
      const Material={MeshPhongMaterial:T.MeshPhongMaterial,MeshBasicMaterial:T.MeshBasicMaterial,MeshLambertMaterial:T.MeshLambertMaterial}[e.type];
      root.add(new T.Mesh(g,new Material(opts)));
    }
    return root;
  }
  return {model,panorama(key){const t=texture(gltf.extras[key]);t.mapping=T.EquirectangularReflectionMapping;return t;}};
}
export function preloadModel(id){
  if(!requests.has(id))requests.set(id,decode(id).then(asset=>assets.set(id,asset)).catch(error=>{requests.delete(id);throw error;}));
  return requests.get(id);
}
export const meshAsset=id=>assets.get(id);
