// Use the game's actual Three namespace. No duplicate renderer or Three.Core.
export async function decodeThreeTexture(decoders, THREE, renderer, input, options={}) {
  const formats=[];
  if (renderer?.isWebGPURenderer) {
    if (renderer.hasFeature('texture-compression-astc')) formats.push('astc');
    if (renderer.hasFeature('texture-compression-bc')) formats.push('bc7');
    if (renderer.hasFeature('texture-compression-etc2')) formats.push('etc2');
  } else if (renderer?.extensions?.has) {
    const ext=renderer.extensions;
    if (ext.has('WEBGL_compressed_texture_astc')) formats.push('astc');
    if (ext.has('EXT_texture_compression_bptc')) formats.push('bc7');
    if (ext.has('WEBGL_compressed_texture_etc')) formats.push('etc2');
    if (ext.has('WEBGL_compressed_texture_s3tc') && ext.has('WEBGL_compressed_texture_s3tc_srgb')) formats.push('s3tc');
  }
  const limit=renderer?.capabilities?.maxTextureSize || 4096;
  const result=await decoders.ktx2(input,{...options,formats:options.uncompressed ? [] : formats,
    maxSize:Math.min(4096,limit,options.maxSize ?? 4096)});
  if (options.signal?.aborted) throw Error('Texture cancelled.');
  const {mipmaps,alpha,format,srgb,premultiplied,bytes}=result;
  const {data,width,height}=mipmaps[0];
  const gpuFormats={astc:THREE.RGBA_ASTC_4x4_Format,bc7:THREE.RGBA_BPTC_Format,
    etc2:alpha ? THREE.RGBA_ETC2_EAC_Format : THREE.RGB_ETC2_Format,
    s3tc:alpha ? THREE.RGBA_S3TC_DXT5_Format : THREE.RGB_S3TC_DXT1_Format};
  const complete=mipmaps.length===1+Math.floor(Math.log2(Math.max(width,height)));
  const texture=format==='rgba8' ? new THREE.DataTexture(data,width,height,THREE.RGBAFormat) :
    new THREE.CompressedTexture(mipmaps,width,height,gpuFormats[format]);
  if (format==='rgba8' && mipmaps.length>1) texture.mipmaps=mipmaps;
  texture.minFilter=complete && mipmaps.length>1 ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  texture.magFilter=THREE.LinearFilter;
  texture.generateMipmaps=false;
  texture.flipY=false;
  texture.premultiplyAlpha=premultiplied;
  texture.colorSpace=srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.userData.studyVerseBytes=bytes;
  texture.needsUpdate=true;
  return texture;
}

export async function decodeThreeGeometry(decoders, THREE, input, options={}) {
  const {attributes,indices,bytes}=await decoders.draco(input,options);
  if (options.signal?.aborted) throw Error('Mesh cancelled.');
  const geometry=new THREE.BufferGeometry();
  try {
    for (const [name,{array,size}] of Object.entries(attributes)) geometry.setAttribute(name,new THREE.BufferAttribute(array,size));
    geometry.setIndex(new THREE.BufferAttribute(indices,1));
    geometry.userData.studyVerseBytes=bytes;
    return geometry;
  } catch (error) { geometry.dispose(); throw error; }
}
