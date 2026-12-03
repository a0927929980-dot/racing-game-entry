import * as T from '../../vendor/three.module.min.js';
import { meshAsset,preloadModel } from './meshAssets3d.js';
import { getCarDef } from '../data/cars.js';

let paintReflection=null;
export const preloadCars=()=>preloadModel('cars');
export function setPaintReflection(map){paintReflection=map;}
export function createCarMesh(id,{ghost=false}={}) {
  const body=meshAsset('cars').model(getCarDef(id).id,paintReflection);
  if(ghost)for(const part of body.children){
    part.material.dispose();
    part.material=new T.MeshBasicMaterial({color:0x39f5ff,transparent:true,opacity:.31,depthWrite:false});
  }
  return body;
}
