// Shared static PNG validation used by Standard and staged Session asset preparation.
export function inspectStaticPng(bytes){
 if(!(bytes instanceof Uint8Array)||bytes.byteLength<33)throw Error('Invalid PNG texture header.');
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 if(v.getUint32(0)!==0x89504e47||v.getUint32(4)!==0x0d0a1a0a||v.getUint32(8)!==13||v.getUint32(12)!==0x49484452)throw Error('Invalid PNG texture header.');
 const width=v.getUint32(16),height=v.getUint32(20);let offset=8,ended=false,idat=false;
 while(offset+12<=bytes.length){const size=v.getUint32(offset);if(size>bytes.length-offset-12)throw Error('Truncated PNG texture.');const kind=v.getUint32(offset+4);
 if(kind===0x6163544c||kind===0x6663544c||kind===0x66644154)throw Error('Animated PNG textures are not supported.');
 if(kind===0x49484452&&offset!==8)throw Error('Duplicate PNG header.');
 if(kind===0x49444154)idat=true;
 offset+=size+12;if(kind===0x49454e44){ended=size===0&&offset===bytes.length;break;}}
 if(!ended||!idat||!width||!height)throw Error('Invalid PNG texture dimensions or end marker.');
 return {width,height};
}
export async function decodeStaticPng(bytes){
 if(typeof createImageBitmap!=='function')throw Error('This browser cannot validate PNG textures.');
 const bitmap=await createImageBitmap(new Blob([Uint8Array.from(bytes)],{type:'image/png'}));
 try{return {width:bitmap.width,height:bitmap.height};}finally{bitmap.close();}
}
