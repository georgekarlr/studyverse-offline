import type { GameModuleRecord } from '../../src/types/study';
import { createP05WebGlFixture } from './p05WebGlFixture';

const source=String.raw`
export function renderGame(ctx) {
  const canvas=document.createElement('canvas');
  canvas.width=32;canvas.height=32;
  ctx.container.append(canvas);
  const gl=canvas.getContext('webgl',{preserveDrawingBuffer:true});
  if(!gl)throw new Error('Native WebGL unavailable.');
  const image=new Image();
  let disposed=false,buffer=null,program=null,vertex=null,fragment=null,texture=null;
  function cleanup(){
    if(disposed)return;disposed=true;
    image.onload=null;image.onerror=null;
    gl.bindBuffer(gl.ARRAY_BUFFER,null);gl.bindTexture(gl.TEXTURE_2D,null);gl.useProgram(null);
    if(buffer)gl.deleteBuffer(buffer);
    if(texture)gl.deleteTexture(texture);
    if(program)gl.deleteProgram(program);
    if(vertex)gl.deleteShader(vertex);
    if(fragment)gl.deleteShader(fragment);
  }
  window.addEventListener('pagehide',cleanup,{once:true});
  function shader(kind,text){
    const shader=gl.createShader(kind);gl.shaderSource(shader,text);gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw new Error('Texture shader failed.');
    return shader;
  }
  image.onerror=function(){cleanup();console.error('P05_TEXTURE_FAILED');};
  image.onload=function(){
    try {
      vertex=shader(gl.VERTEX_SHADER,'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}');
      fragment=shader(gl.FRAGMENT_SHADER,'precision mediump float;uniform sampler2D tex;void main(){gl_FragColor=texture2D(tex,vec2(.5,.5));}');
      program=gl.createProgram();gl.attachShader(program,vertex);gl.attachShader(program,fragment);gl.linkProgram(program);
      if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw new Error('Texture program failed.');
      gl.useProgram(program);
      buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
      gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
      const attr=gl.getAttribLocation(program,'p');gl.enableVertexAttribArray(attr);gl.vertexAttribPointer(attr,2,gl.FLOAT,false,0,0);
      texture=gl.createTexture();gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,texture);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
      gl.uniform1i(gl.getUniformLocation(program,'tex'),0);
      gl.viewport(0,0,32,32);gl.drawArrays(gl.TRIANGLES,0,3);
      const pixel=new Uint8Array(4);gl.readPixels(16,16,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
      if(gl.getError()!==gl.NO_ERROR||Math.abs(pixel[0]-20)>2||Math.abs(pixel[1]-148)>2||Math.abs(pixel[2]-96)>2)throw new Error('Texture pixel mismatch.');
      let missing=false;
      try{window.StudyVerseAssets.getImageUrl('other-project.png');}catch(_){missing=true;}
      if(!missing)throw new Error('Unknown texture lookup unexpectedly succeeded.');
      console.log('P05_TEXTURE_PIXELS_OK');
      cleanup();
      if(gl.isTexture(texture)||gl.isBuffer(buffer)||gl.isProgram(program))throw new Error('Texture cleanup failed.');
      console.log('P05_TEXTURE_CLEANUP_OK');
      ctx.submit({kind:'single_choice',choiceId:ctx.item.content.options[0].id});
    }catch(error){cleanup();console.error('P05_TEXTURE_FAILED: '+error.message);}
  };
  image.src=window.StudyVerseAssets.getImageUrl('assets/texture.png');
}
`;

export function createP05TextureFixture():GameModuleRecord {
  return {...createP05WebGlFixture(),id:'p05_texture_fixture',name:'Local texture verification',source_code:source,files:[{path:'src/main.js',content:source}]};
}
