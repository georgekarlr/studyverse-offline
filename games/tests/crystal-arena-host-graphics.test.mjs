import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {VERTEX_FLOATS,PART_FLOATS} from '../standard-study-games/crystal-arena-3d-playcanvas/src/rendering/composite-format.js';
import {CAST_BUFFER,CAST_RESET} from '../standard-study-games/crystal-arena-3d-playcanvas/src/gameplay/attack-combo.js';
const base=new URL('../standard-study-games/crystal-arena-3d-playcanvas/',import.meta.url);
// Mirrors the current host's named-variable export branch, which registers
// only the first identifier of each export const/let/var declaration.
function hostNamedVariables(source){
 const exports={};
 const code=source.replace(/^export\s+(const|let|var)\s+([A-Za-z_$][\w$]*)/gm,(_,kind,name)=>'Object.defineProperty(exports,'+JSON.stringify(name)+',{enumerable:true,get:function(){return '+name+';}}); '+kind+' '+name).replace(/^export\s+(?=function\b)/gm,'');
 new Function('exports',code)(exports);return exports;
}
test('required format and combo constants survive hosted named-variable export rewriting',()=>{
 const before=hostNamedVariables('export const VERTEX_FLOATS=10,PART_FLOATS=32,PART_TEXELS=8;');
 assert.equal(before.VERTEX_FLOATS,10);assert.equal(before.PART_TEXELS,undefined);assert.equal(Number.isNaN(16*before.PART_TEXELS),true);
 const after=hostNamedVariables(readFileSync(new URL('src/rendering/composite-format.js',base),'utf8'));
 assert.deepEqual([after.VERTEX_FLOATS,after.PART_FLOATS],[VERTEX_FLOATS,PART_FLOATS]);
 const combo=hostNamedVariables(readFileSync(new URL('src/gameplay/attack-combo.js',base),'utf8'));
 assert.equal(combo.CAST_BUFFER,CAST_BUFFER);assert.equal(combo.CAST_RESET,CAST_RESET);
});
