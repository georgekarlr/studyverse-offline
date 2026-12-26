/** Minimal editable Word OOXML package, generated locally with ZIP STORE. */
const enc=new TextEncoder();
const crcTable=Uint32Array.from({length:256},(_,i)=>{
 let c=i;for(let n=0;n<8;n++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;
});
function crc32(bytes:Uint8Array){let c=0xffffffff;for(const b of bytes)c=crcTable[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
type Part={name:string;data:string|Uint8Array};
export const DOCX_MIME='application/vnd.openxmlformats-officedocument.wordprocessingml.document';
export function zipDocx(parts:readonly Part[]):Blob{
 const local:ArrayBuffer[]=[],central:ArrayBuffer[]=[];let offset=0,centralSize=0;
 const add=(arr:ArrayBuffer[],bytes:Uint8Array)=>{const copy=new Uint8Array(bytes.length);copy.set(bytes);arr.push(copy.buffer);};
 for(const part of parts){
  const name=enc.encode(part.name),data=typeof part.data==='string'?enc.encode(part.data):part.data;
  const crc=crc32(data),head=new Uint8Array(30+name.length),v=new DataView(head.buffer);
  v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,0x800,true);
  v.setUint16(12,33,true);v.setUint32(14,crc,true);v.setUint32(18,data.length,true);
  v.setUint32(22,data.length,true);v.setUint16(26,name.length,true);head.set(name,30);
  const dir=new Uint8Array(46+name.length),d=new DataView(dir.buffer);
  d.setUint32(0,0x02014b50,true);d.setUint16(4,20,true);d.setUint16(6,20,true);d.setUint16(8,0x800,true);
  d.setUint16(14,33,true);d.setUint32(16,crc,true);d.setUint32(20,data.length,true);
  d.setUint32(24,data.length,true);d.setUint16(28,name.length,true);d.setUint32(42,offset,true);dir.set(name,46);
  add(local,head);add(local,data);add(central,dir);offset+=head.length+data.length;centralSize+=dir.length;
 }
 const end=new ArrayBuffer(22),e=new DataView(end);
 e.setUint32(0,0x06054b50,true);e.setUint16(8,parts.length,true);e.setUint16(10,parts.length,true);
 e.setUint32(12,centralSize,true);e.setUint32(16,offset,true);
 return new Blob([...local,...central,end],{type:DOCX_MIME});
}
export const xml=(value:string)=>value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,'')
 .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
const declaration='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const relNS='http://schemas.openxmlformats.org/package/2006/relationships';
const officeNS='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
export function paragraph(text:string,style:'body'|'title'|'group'|'item'|'answer'='body'):string{
 const heading=style==='title'||style==='group'||style==='item';
 const size=style==='title'?36:style==='group'?28:style==='item'?24:22;
 const props='<w:pPr><w:spacing w:before="'+(heading?180:0)+'" w:after="90"/>'+
  (heading?'<w:keepNext/>':'')+(style==='title'?'<w:jc w:val="center"/>':'')+'</w:pPr>';
 const run='<w:rPr>'+(heading?'<w:b/>':'')+'<w:sz w:val="'+size+'"/>'+
  (style==='answer'?'<w:color w:val="444444"/>':'')+'</w:rPr>';
 return '<w:p>'+props+'<w:r>'+run+text.split(/\r?\n/).map((s,i)=>(i?'<w:br/>':'')+'<w:t xml:space="preserve">'+xml(s)+'</w:t>').join('')+'</w:r></w:p>';
}
export const pageBreak=()=>'<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
export function matchingTable(left:string[],right:string[],leftPictures:string[]=[],rightPictures:string[]=[]):string{
 const cell=(s:string,picture="")=>'<w:tc><w:tcPr><w:tcW w:w="4500" w:type="dxa"/></w:tcPr>'+paragraph(s)+picture+'</w:tc>';
 const row=(a:string,b:string,i=-1)=>'<w:tr><w:trPr><w:cantSplit/></w:trPr>'+cell(a,leftPictures[i])+cell(b,rightPictures[i])+'</w:tr>';
 return '<w:tbl><w:tblPr><w:tblW w:w="9000" w:type="dxa"/><w:tblBorders>'+
  ['top','left','bottom','right','insideH','insideV'].map(k=>'<w:'+k+' w:val="single" w:sz="4" w:color="BBBBBB"/>').join('')+
  '</w:tblBorders></w:tblPr><w:tblGrid><w:gridCol w:w="4500"/><w:gridCol w:w="4500"/></w:tblGrid>'+
  row('Column A','Column B')+Array.from({length:Math.max(left.length,right.length)},(_,i)=>row(left[i]??'',right[i]??'',i)).join('')+'</w:tbl>';
}
type Embedded={data:Uint8Array;ext:'png'|'jpeg';width:number;height:number;alt:string};
export class WordDocument{
 private body:string[]=[];private images:Embedded[]=[];private bytes=0;
 add(markup:string){this.body.push(markup);}
 async addImage(blob:Blob,alt:string){
  this.add(await this.imageMarkup(blob,alt));
 }
 async imageMarkup(blob:Blob,alt:string,limit=5200000){
  const bitmap=await createImageBitmap(blob);
  try{
   const scale=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));
   const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
   const ctx=canvas.getContext('2d');if(!ctx)throw Error('Could not prepare a Study Item image.');
   ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
   const png=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Could not embed a Study Item image.')),'image/png'));
   const data=new Uint8Array(await png.arrayBuffer());this.bytes+=data.length;
   if(this.bytes>80*1024*1024)throw Error('The exported images exceed 80 MiB. Include fewer items.');
   const i=this.images.length+1,w=canvas.width,h=canvas.height;
   this.images.push({data,ext:'png',width:w,height:h,alt});
   const ratio=Math.min(9525,limit/w,Math.min(limit,3600000)/h),cx=Math.round(w*ratio),cy=Math.round(h*ratio);
   return '<w:p><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="'+cx+'" cy="'+cy+'"/><wp:docPr id="'+i+'" name="Study illustration" descr="'+xml(alt)+'"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="'+i+'" name="Study illustration"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rId'+i+'"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="'+cx+'" cy="'+cy+'"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>';
  }finally{bitmap.close();}
 }
 finish():Blob{
  const documentXml=declaration+'<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="'+officeNS+'" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body>'+this.body.join('')+'<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1080" w:right="1080" w:bottom="1080" w:left="1080" w:header="540" w:footer="540" w:gutter="0"/></w:sectPr></w:body></w:document>';
  const rels=(body:string)=>declaration+'<Relationships xmlns="'+relNS+'">'+body+'</Relationships>';
  return zipDocx([
   {name:'[Content_Types].xml',data:declaration+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'},
   {name:'_rels/.rels',data:rels('<Relationship Id="rId1" Type="'+officeNS+'/officeDocument" Target="word/document.xml"/>')},
   {name:'word/document.xml',data:documentXml},
   {name:'word/_rels/document.xml.rels',data:rels(this.images.map((_,i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+officeNS+'/image" Target="media/image'+(i+1)+'.png"/>').join(''))},
   ...this.images.map((im,i)=>({name:'word/media/image'+(i+1)+'.png',data:im.data}))
  ]);
 }
}
