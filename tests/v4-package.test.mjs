import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { readGameTree } from '../vendor/makefun-game.ts';

const game = fileURLToPath(new URL('../game', import.meta.url));
const shots = new URL('../screenshots/', import.meta.url);
test('v4 image evidence fits the four-frame JPEG and base64 budgets', () => {
  const names = readdirSync(shots);
  assert.equal(names.length,4);
  let encoded = 0;
  for (const name of names) {
    assert.match(name,/\.jpg$/);
    const image = readFileSync(new URL(name,shots));
    assert.ok(image.length<=200_000,name+' exceeds 200,000 bytes');
    encoded += image.toString('base64').length;
  }
  assert.ok(encoded<=1_050_000,'encoded screenshots total '+encoded);
});

test('v4 static game fits the delivery footprint and contains no remote URLs or dynamic code constructors', () => {
  const {files} = readGameTree(game);
  assert.ok(files.reduce((sum,file)=>sum+file.bytes,0)<=36_000_000);
  for (const {path,bytes} of files) {
    assert.ok(bytes<=15_000_000,path);
    assert.doesNotMatch(path,/replayDriver/);
    if (/\.(?:css|html|js|txt|json)$/i.test(path)) {
      assert.doesNotMatch(readFileSync(join(game,path),'utf8'),/https?:\/\/|\beval\s*\(|\bnew\s+Function\s*\(|replayDriver/,path);
    }
  }
});

test('all six playable meshes have automotive paint and separate brake rotors', () => {
  const bytes = readFileSync(join(game,'art/cars.glb'));
  const doc = JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)));
  assert.equal(doc.meshes.length,6);
  for (const car of doc.meshes) {
    const materials = car.primitives.map(p=>doc.materials[p.material]);
    const paint = materials.find(m=>m.extras.type==='MeshPhysicalMaterial'&&m.pbrMetallicRoughness.metallicFactor===.38);
    assert.equal(paint?.pbrMetallicRoughness.roughnessFactor,.2,car.name);
    assert.equal(paint.extras.envMapIntensity,1.15,car.name);
    assert.deepEqual(paint.extensions.KHR_materials_clearcoat,{clearcoatFactor:1,clearcoatRoughnessFactor:.07});
    assert.ok(materials.some(m=>m.name==='brake-disc'),car.name);
  }
});
