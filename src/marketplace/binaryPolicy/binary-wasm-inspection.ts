import {BINARY_WIRE_LIMITS,type BinaryWorkBudget} from './binary-validation-budget.ts';

const MAX_SECTIONS=256,MAX_VECTOR=50000,MAX_NAME=4096,MAX_MEMORY_PAGES=4096,MAX_TABLE_ELEMENTS=100000;
const MAX_LOCALS=100000,MAX_BODY=1024*1024;
const decoder=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
function invalid():never{throw new Error('Invalid or unsupported WebAssembly module structure.');}

/** Bounded cursor for a section or function body. Unsigned LEB128 accepts
 * legal padded encodings but rejects overflow and unterminated values. */
class Cursor{
 private at=0;
 constructor(private readonly bytes:Uint8Array){}
 get remaining(){return this.bytes.length-this.at;}
 byte():number{if(!this.remaining)invalid();return this.bytes[this.at++];}
 uint():number{
  let value=0;
  for(let i=0;i<5;i++){
   const b=this.byte();
   if(i===4&&(b&0xf0)!==0)invalid();
   value+=(b&127)*2**(7*i);
   if(!(b&128))return value;
  }
  return invalid();
 }
 take(n:number):Uint8Array{
  if(!Number.isSafeInteger(n)||n<0||n>this.remaining)invalid();
  const result=this.bytes.subarray(this.at,this.at+n);this.at+=n;return result;
 }
 section(n:number):Cursor{return new Cursor(this.take(n));}
 name():string{const n=this.uint();if(n>MAX_NAME)invalid();return decoder.decode(this.take(n));}
 done(){if(this.remaining)invalid();}
}
function count(c:Cursor,budget:BinaryWorkBudget,max=MAX_VECTOR):number{
 const n=c.uint();if(n>max)invalid();budget.charge('structuralRecords',n);return n;
}
function valueType(c:Cursor):void{
 // Numeric, SIMD and basic reference types; no GC/typed references.
 if(![0x7f,0x7e,0x7d,0x7c,0x7b,0x70,0x6f].includes(c.byte()))invalid();
}
function limits(c:Cursor,max:number):number{
 // Explicit maximum required. No shared, memory64 or other limit flags.
 if(c.byte()!==1)invalid();
 const min=c.uint(),upper=c.uint();
 if(min>upper||upper>max)invalid();
 return upper;
}
function table(c:Cursor,budget:BinaryWorkBudget):void{
 if(![0x70,0x6f].includes(c.byte()))invalid();
 budget.charge('wasmTableElements',limits(c,MAX_TABLE_ELEMENTS));
}
function memory(c:Cursor,budget:BinaryWorkBudget):void{
 budget.charge('wasmMemoryPages',limits(c,MAX_MEMORY_PAGES));
}
/** Conservative static inspection, never compile or instantiate in the
 * Worker. Instruction/type semantics are not a substitute for engine
 * validation, and declarations cannot bound runtime work or JS allocations. */
export function inspectWasmModule(bytes:Uint8Array,budget:BinaryWorkBudget):void{
 if(bytes.length<8||bytes.length>BINARY_WIRE_LIMITS.wasm)invalid();
 const c=new Cursor(bytes);
 for(const expected of [0,97,115,109,1,0,0,0])if(c.byte()!==expected)invalid();
 // DataCount is ordered before Code and Data, despite its section ID.
 const order=[1,2,3,4,5,6,7,8,9,12,10,11];
 let last=-1,sections=0,types=0,imports=0,functions=0,tables=0,memories=0,globals=0;
 let codeCount=0,dataCount:number|undefined,dataSegments=0;
 const exported=new Set<string>();
 while(c.remaining){
  if(++sections>MAX_SECTIONS)invalid();
  budget.charge('structuralRecords',1);
  const id=c.byte(),s=c.section(c.uint());
  if(id===0){s.name();s.take(s.remaining);continue;}
  const rank=order.indexOf(id);
  if(rank<=last||rank<0)invalid();
  last=rank;
  switch(id){
   case 1:
    types=count(s,budget);
    for(let i=0;i<types;i++){
     if(s.byte()!==0x60)invalid();
     for(let n=count(s,budget,1024);n>0;n--)valueType(s);
     for(let n=count(s,budget,1024);n>0;n--)valueType(s);
    }
    break;
   case 2:
    for(let n=count(s,budget);n>0;n--){
     s.name();s.name();
     switch(s.byte()){
      case 0:if(s.uint()>=types)invalid();imports++;break;
      case 1:if(++tables>1)invalid();table(s,budget);break;
      case 2:if(++memories>1)invalid();memory(s,budget);break;
      case 3:valueType(s);if(s.byte()>1)invalid();globals++;break;
      default:invalid();
     }
    }
    budget.charge('wasmFunctions',imports);
    break;
   case 3:
    functions=count(s,budget);
    if(functions+imports>MAX_VECTOR)invalid();
    budget.charge('wasmFunctions',functions);
    for(let i=0;i<functions;i++)if(s.uint()>=types)invalid();
    break;
   case 4:
    for(let n=count(s,budget,1);n>0;n--){if(++tables>1)invalid();table(s,budget);}
    break;
   case 5:
    for(let n=count(s,budget,1);n>0;n--){if(++memories>1)invalid();memory(s,budget);}
    break;
   case 6:
    // Initializer expressions are left to the engine; count and bound section.
    {const n=count(s,budget);globals+=n;if(n===0&&s.remaining)invalid();s.take(s.remaining);}
    break;
   case 7:
    for(let n=count(s,budget);n>0;n--){
     const name=s.name();if(exported.has(name))invalid();exported.add(name);
     const kind=s.byte(),index=s.uint(),bounds=[imports+functions,tables,memories,globals];
     if(kind>3||index>=bounds[kind])invalid();
    }
    break;
   case 8:if(s.uint()>=imports+functions)invalid();break;
   case 9:
    {const n=count(s,budget);if(n===0&&s.remaining)invalid();s.take(s.remaining);}
    break;
   case 12:dataCount=count(s,budget);break;
   case 10:
    codeCount=count(s,budget);
    if(codeCount!==functions)invalid();
    for(let i=0;i<codeCount;i++){
     const size=s.uint();if(size<2||size>MAX_BODY)invalid();
     const body=s.section(size);
     let locals=0;
     for(let n=count(body,budget,MAX_LOCALS);n>0;n--){
      locals+=body.uint();if(locals>MAX_LOCALS)invalid();valueType(body);
     }
     budget.charge('structuralRecords',locals);
     const instructions=body.take(body.remaining);
     if(!instructions.length||instructions[instructions.length-1]!==0x0b)invalid();
    }
    break;
   case 11:
    // Segment modes, offset expressions and data semantics are engine checks.
    dataSegments=count(s,budget);
    if(dataSegments===0&&s.remaining)invalid();s.take(s.remaining);
    break;
  }
  s.done();
 }
 if(codeCount!==functions||(dataCount!==undefined&&dataCount!==dataSegments))invalid();
}
