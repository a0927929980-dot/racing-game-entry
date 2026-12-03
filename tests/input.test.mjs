import test from 'node:test';
import assert from 'node:assert/strict';
import { createInputController } from '../game/src/ui/inputController.js';

test('mouse chords preserve throttle when drift is pressed and released, and blur releases both',()=>{
  const win=new EventTarget(), stage=new EventTarget(), previous=globalThis.window;
  globalThis.window=win;
  function emit(host,type,fields){
    const e=new Event(type);
    for(const [key,value] of Object.entries(fields))Object.defineProperty(e,key,{value});
    host.dispatchEvent(e);
  }
  try{
    stage.closest=()=>null;
    stage.getBoundingClientRect=()=>({left:0,width:1280});
    const input=createInputController(stage,()=>true,{});
    input.toggleMouse();
    emit(stage,'mousedown',{buttons:2});assert.equal(input.read(1/60).drift,true);
    emit(stage,'mousedown',{buttons:3});
    let state=input.read(1/60);assert.equal(state.throttle,1);assert.equal(state.drift,true);
    emit(win,'mouseup',{buttons:1});state=input.read(1/60);
    assert.equal(state.throttle,1);assert.equal(state.drift,false);
    emit(win,'pointermove',{clientX:1050});assert.ok(input.read(.1).steer>.5);
    emit(win,'blur',{});state=input.read(1/60);assert.equal(state.throttle,0);assert.equal(state.steer,0);
    input.toggleMouse();emit(stage,'mousedown',{buttons:1});assert.equal(input.read(1/60).throttle,0);
  }finally{if(previous===undefined)delete globalThis.window;else globalThis.window=previous;}
});
