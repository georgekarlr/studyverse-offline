// Executed only by games with their own WebGPU renderer. No device is
// requested here and no visibility data crosses the sandbox boundary.
const CULL_SHADER = `
struct View {
  planes: array<vec4<f32>, 6>,
  params: vec4<u32>,
}
struct Draw {
  elements: u32,
  instances: atomic<u32>,
  first: u32,
  base: i32,
  firstInstance: u32,
}
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var<storage, read> spheres: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read_write> ids: array<u32>;
@group(0) @binding(3) var<storage, read_write> draw: Draw;

@compute @workgroup_size(64)
fn cull(@builtin(global_invocation_id) invocationId: vec3<u32>) {
  let id = invocationId.x;
  if (id >= view.params.x) { return; }
  let sphere = spheres[id];
  for (var i = 0u; i < 6u; i++) {
    let plane = view.planes[i];
    if (dot(plane.xyz, sphere.xyz) + plane.w < -sphere.w) { return; }
  }
  let slot = atomicAdd(&draw.instances, 1u);
  ids[slot] = id;
}
`;

export const GPU_CULLING_SOURCE = String.raw`
  var cullPipelines = new WeakMap(), cullBytes=0, cullInputs=0;
  async function createGpuCullingBatch(device, options={}) {
    const {capacity,elementCount,indexed=false,signal}=options;
    if (!Number.isInteger(capacity) || capacity<1 || capacity>65536 ||
        !Number.isInteger(elementCount) || elementCount<1 || elementCount>16777216)
      throw Error('Choose a valid instance capacity and element count.');
    const size=capacity*20+132;
    const usage=globalThis.GPUBufferUsage;
    if (!device?.createComputePipelineAsync || !usage || signal?.aborted || memoryStopped) return null;
    let pipeline=cullPipelines.get(device);
    if (!pipeline) {
      pipeline=Promise.resolve().then(()=>device.createComputePipelineAsync({
        layout:'auto', compute:{module:device.createShaderModule({code:${JSON.stringify(CULL_SHADER)}}),entryPoint:'cull'}
      })).catch(()=>null);
      cullPipelines.set(device,pipeline);
    }
    const ready=await pipeline;
    if (!ready || signal?.aborted || memoryStopped || memoryPressure || cullBytes+size>16*1024*1024) return null;

    const owned=[];
    let closed=false, count=0, encoded=false, group, ids, args, spheres, view;
    const uniforms=new Float32Array(28), params=new Uint32Array(uniforms.buffer,96,4);
    cullBytes+=size;
    function dispose(){
      if (closed) return;
      closed=true; cullBytes-=size;
      signal?.removeEventListener('abort',dispose);
      for(const buffer of owned) buffer.destroy();
      owned.length=0;
      group=ids=args=spheres=view=null;
    }
    function buffer(bytes,flags){
      const object=device.createBuffer({size:bytes,usage:flags});
      owned.push(object);
      return object;
    }
    device.pushErrorScope('out-of-memory');
    device.pushErrorScope('validation');
    try {
      view=buffer(112,usage.UNIFORM|usage.COPY_DST);
      spheres=buffer(capacity*16,usage.STORAGE|usage.COPY_DST);
      ids=buffer(capacity*4,usage.STORAGE|usage.VERTEX);
      args=buffer(20,usage.STORAGE|usage.INDIRECT|usage.COPY_DST);
      device.queue.writeBuffer(args,0,new Uint32Array([elementCount,0,0,0,0]));
      group=device.createBindGroup({layout:ready.getBindGroupLayout(0),
        entries:[view,spheres,ids,args].map((buffer,binding)=>({binding,resource:{buffer}}))});
    } catch {dispose();}
    // Pop both scopes before yielding to other renderer work.
    const errors=await Promise.all([device.popErrorScope(),device.popErrorScope()]).catch(()=>[true]);
    if (closed || errors.some(Boolean) || signal?.aborted || memoryStopped) {dispose();return null;}
    signal?.addEventListener('abort',dispose,{once:true});
    device.lost.then(dispose,dispose);
    if (registerGlobalCleanup) registerGlobalCleanup(dispose);

    function setBounds(values) {
      if (closed || !(values instanceof Float32Array) || values.length%4 || values.length>capacity*4)
        throw Error('Expected packed world-space bounding spheres.');
      for (let i=0;i<values.length;i++) {
        if (!Number.isFinite(values[i]) || (i%4===3 && values[i]<0)) throw Error('Invalid bounding sphere.');
      }
      count=values.length/4;
      encoded=false;
      if (count) device.queue.writeBuffer(spheres,0,values);
    }
    function encode(encoder,planes) {
      if (closed || !encoder || planes?.length!==24) throw Error('Provide six inward-facing frustum planes.');
      encoded=false;
      // Normalize once per view instead of once per sphere.
      for (let i=0;i<24;i+=4) {
        const length=Math.hypot(planes[i],planes[i+1],planes[i+2]);
        if (!Number.isFinite(length) || length<=0) throw Error('Invalid frustum plane.');
        for(let k=i;k<i+4;k++) {
          uniforms[k]=planes[k]/length;
          if(!Number.isFinite(uniforms[k])) throw Error('Invalid frustum plane.');
        }
      }
      params[0]=count;
      device.queue.writeBuffer(view,0,uniforms);
      encoder.clearBuffer(args,4,4);
      if (count) {
        const pass=encoder.beginComputePass();
        try {pass.setPipeline(ready);pass.setBindGroup(0,group);pass.dispatchWorkgroups(Math.ceil(count/64));}
        finally {pass.end();}
        cullInputs+=count;
      }
      encoded=true;
    }
    function draw(pass,slot) {
      if (closed || !encoded || !Number.isInteger(slot) || slot<0 || slot>=device.limits.maxVertexBuffers)
        throw Error('Encode visibility first and supply the instance ID buffer slot.');
      pass.setVertexBuffer(slot,ids);
      if (indexed) pass.drawIndexedIndirect(args,0);
      else pass.drawIndirect(args,0);
    }
    return Object.freeze({setBounds,encode,draw,dispose,gpuBytes:size,get disposed(){return closed;}});
  }
`;
