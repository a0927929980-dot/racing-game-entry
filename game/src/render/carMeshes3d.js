import * as T from '../../vendor/three.module.min.js';
import { meshAsset,preloadModel } from './meshAssets3d.js';
import { getCarDef } from '../data/cars.js';

export const preloadCars=()=>Promise.all(['cars','fixtures'].map(preloadModel));
export const fixture=name=>meshAsset('fixtures').model(name);
export function createCarMesh(id,{ghost=false}={}) {
  const body=meshAsset('cars').model(getCarDef(id).id);
  if(ghost)for(const part of body.children){
    part.castShadow=false;part.material.dispose();
    part.material=new T.MeshBasicMaterial({color:0x39f5ff,transparent:true,opacity:.31,depthWrite:false});
  }
  return body;
}
