// Run from any directory. Chrome bakes procedural circuit and chassis geometry into standard glTF binary.
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { openChrome } from '../../tests/offlineChrome.mjs';

const app=await openChrome(fileURLToPath(new URL('../../',import.meta.url)));
try {
  await app.navigate('/tools/art/bakeMeshes.js');
  await app.waitFor('document.readyState==="complete"');
  for(const id of (process.argv.length>2?process.argv.slice(2):['cars','fixtures','night_city','desert_offroad','rainy_mountain'])){
    const length=await app.evaluate(`import('/tools/art/bakeMeshes.js').then(m=>(window.modelBytes=m.bakeScene(${JSON.stringify(id)})).length)`);
    const chunks=[];
    for(let i=0;i<length;i+=524288)chunks.push(await app.evaluate(`modelBytes.slice(${i},${i+524288})`));
    const bytes=Buffer.from(chunks.join(''),'base64');
    await writeFile(new URL('../../game/art/'+id+'.glb',import.meta.url),bytes);
    console.log(id,bytes.length);
  }
} finally {await app.close();}
