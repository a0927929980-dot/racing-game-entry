import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CARS } from '../game/src/data/cars.js';
import { TRACKS } from '../game/src/data/tracks.js';
import { createTrackModel } from '../game/src/sim/trackModel.js';

function readScene(id) {
  const data=readFileSync(new URL('../game/art/'+id+'.glb',import.meta.url));
  const jsonEnd=20+data.readUInt32LE(12),binStart=jsonEnd+8;
  assert.equal(data.toString('ascii',0,4),'glTF');
  assert.equal(data.readUInt32LE(4),2);
  assert.equal(data.readUInt32LE(8),data.length);
  assert.equal(data.readUInt32LE(jsonEnd)+binStart,data.length);
  const model=JSON.parse(data.subarray(20,jsonEnd));
  const accessor=index=>{
    const a=model.accessors[index],v=model.bufferViews[a.bufferView];
    const size={SCALAR:1,VEC2:2,VEC3:3,VEC4:4}[a.type];
    const Type={5126:Float32Array,5125:Uint32Array,5123:Uint16Array}[a.componentType];
    return new Type(data.buffer,data.byteOffset+binStart+v.byteOffset,a.count*size);
  };
  for(const image of model.images)assert.ok(!image.uri&&model.bufferViews[image.bufferView]);
  for(const buffer of model.buffers)assert.ok(!buffer.uri);
  for(const mesh of model.meshes)for(const p of mesh.primitives){
    const pos=model.accessors[p.attributes.POSITION],ids=accessor(p.indices);
    assert.equal(ids.length%3,0);
    for(const index of ids)if(index>=pos.count)assert.fail(mesh.name+' references an absent vertex');
    for(const key of ['NORMAL','COLOR_0','TEXCOORD_0'])assert.equal(model.accessors[p.attributes[key]].count,pos.count);
  }
  return {model,accessor};
}

test('Six distinct locally embedded chassis rest on four wheels',()=>{
  const {model,accessor}=readScene('cars');
  assert.deepEqual(model.meshes.map(m=>m.name),CARS.map(c=>c.id));
  const shapes=new Set();
  for(const mesh of model.meshes){
    const points=mesh.primitives.flatMap(p=>Array.from(accessor(p.attributes.POSITION)));
    const ys=points.filter((_,i)=>i%3===1);
    assert.ok(Math.min(...ys)>-.7 && Math.min(...ys)<=.1,mesh.name+' chassis ground clearance');
    shapes.add(ys.length+':'+Math.max(...ys).toFixed(2));
  }
  assert.equal(shapes.size,6);
});
for(const spec of TRACKS)test(spec.nameEn+' road mesh follows simulated elevation and banking on both edges',()=>{
  const {model,accessor}=readScene(spec.id),track=createTrackModel(spec);
  const road=model.meshes[0].primitives.find(p=>model.materials[p.material].extras.type==='MeshPhongMaterial');
  const points=accessor(road.attributes.POSITION),quads=points.length/12;
  assert.ok(quads>=track.totalLength/18);
  for(let i=0;i<quads;i++)for(const [corner,side] of [[0,-1],[1,1]]){
    const s=track.totalLength*i/quads,d=side*track.width/2,p=track.sampleAtS(s,d);
    const off=i*12+corner*3;
    assert.ok(Math.hypot(points[off]-p.x,points[off+1]-track.groundZ(s,d),points[off+2]-p.y)<.002);
  }
  for(const k of ['reflection','sky'])assert.ok(model.images[model.extras[k]]);
});
