// Called by the module lexer's existing worker pass, including expressions
// inside templates. Strings, comments and regex literals are already skipped.
const globals=new Set(['window','globalThis','self','defaultView']);
const workerMethods=new Set(['runWasm','createPhysicsWorker','createPhysicsPool']);
const identifier=/(?:[$_\p{ID_Continue}\u200c\u200d]|\\u(?:\{[\da-fA-F]{1,6}\}|[\da-fA-F]{4}))+/uy;

export function assetReferences(source:string,skipLiteral:(source:string,index:number)=>number) {
  const methods=new Set<string>();
  let opaque=false,worker=false;
  function next(index:number) {
    while (index<source.length) {
      if (/\s/.test(source[index])) index++;
      else if (source[index]==='/' && (source[index+1]==='/' || source[index+1]==='*'))
        index=skipLiteral(source,index);
      else break;
    }
    return index;
  }
  function nameAt(index:number) {
    identifier.lastIndex=index;
    const token=identifier.exec(source)?.[0];
    if (!token?.includes('\\')) return token;
    return token.replace(/\\u(?:\{([\da-fA-F]+)\}|([\da-fA-F]{4}))/g,(_,long,short)=>
      String.fromCodePoint(Math.min(0x10ffff,parseInt(long ?? short,16))));
  }
  function read(index:number) {
    const name=nameAt(index);
    if (!name) return index+1;
    const end=identifier.lastIndex;
    if (name!=='StudyVerseAssets' && !globals.has(name)) return end;
    const op=next(end);
    const dot=source.startsWith('?.',op) ? 2 : source[op]==='.' ? 1 : 0;
    const member=next(op+dot);
    // A global alias, destructuring or a computed member may use any method.
    // It never grants worker permission by itself.
    if (!dot || source[member]==='[') opaque=true;
    else if (name==='StudyVerseAssets') {
      const method=nameAt(member);
      if (!method) opaque=true;
      else {
        methods.add(method);
        if (workerMethods.has(method)) {
          const call=next(identifier.lastIndex);
          if (source[call]==='(' || (source.startsWith('?.',call) && source[next(call+2)]==='(')) worker=true;
        }
      }
    }
    return end;
  }
  return {read,result:()=>({methods:opaque ? undefined : methods,worker})};
}
