declare module 'draco3dgltf/draco_decoder_gltf_nodejs.js' {
  type Mesh = {num_points():number; num_faces():number};
  type Buffer = {Init(source:Uint8Array, length:number):void};
  type Attribute = {ptr:number; num_components():number};
  interface Decoder {
    GetEncodedGeometryType(buffer:Buffer):number;
    DecodeBufferToMesh(buffer:Buffer,mesh:Mesh):{ok():boolean};
    GetTrianglesUInt16Array(mesh:Mesh,length:number,ptr:number):boolean;
    GetTrianglesUInt32Array(mesh:Mesh,length:number,ptr:number):boolean;
    GetAttributeByUniqueId(mesh:Mesh,id:number):Attribute;
    GetAttributeDataArrayForAllPoints(mesh:Mesh,attribute:Attribute,type:number,length:number,ptr:number):boolean;
  }
  export interface DracoCodec {
    DT_INT8:number; DT_UINT8:number; DT_INT16:number; DT_UINT16:number; DT_UINT32:number; DT_FLOAT32:number;
    HEAPU8:Uint8Array;
    TRIANGULAR_MESH:number;
    Mesh:new()=>Mesh;
    DecoderBuffer:new()=>Buffer;
    Decoder:new()=>Decoder;
    _malloc(length:number):number;
    _free(ptr:number):void;
    destroy(value:Mesh|Decoder|Buffer):void;
  }
  export default function createDecoder(options?:{wasmBinary:ArrayBuffer}):Promise<DracoCodec>;
}
