import test from 'node:test';
import {runSessionAssetDecodeChecks} from './sessionAssetDecode.checks.js';
test('staged mixed asset semantic decoding and bounds',async()=>{
 const png=Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='),c=>c.charCodeAt(0));
 await runSessionAssetDecodeChecks(png,async()=>({width:1,height:1}));
});
