// Named meshes in a StudyVerse model library are addressed by their authored
// names, including the scenery libraries whose glTF nodes are anonymous.
export async function loadLibrary(app,path,names,signal,maxBytes){
  const api=window.StudyVerseAssets,meta=api?.getMetadata(path);
  if(!meta||meta.byteLength<28||meta.byteLength>maxBytes)throw Error('Invalid model size.');
  const asset=await api.loadModel(app,path,{signal});
  if(signal.aborted)throw Error('Loading cancelled.');
  const {renders,data}=asset.resource;
  const meshes=Object.create(null);
  if(renders.length!==names.length)throw Error('Incomplete scene library.');
  for(let i=0;i<renders.length;i++){
    const name=data.gltf.meshes[i].name;
    const parts=renders[i].resource.meshes;
    if(!names.includes(name)||meshes[name]||parts.length!==1)throw Error('Invalid model group.');
    const mesh=parts[0];
    const n=mesh.vertexBuffer.numVertices,count=mesh.primitive[0].count;
    if(n<3||n>8192||count<3||count>49152||count%3||!mesh.primitive[0].indexed)
      throw Error('Invalid model bounds.');
    meshes[name]=mesh;
  }
  return {meshes,asset};
}
