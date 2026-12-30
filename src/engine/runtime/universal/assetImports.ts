// The module lexer already skips comments, strings and regular expressions.
// Only prove simple, local bindings. An escaping reference keeps the whole
// API, but never grants worker permissions on its own.
const globals=new Set(['window','globalThis','self','defaultView']);
const workerMethods=new Set(['runWasm','createPhysicsWorker','createPhysicsPool']);
const identifier=/(?:[$_\p{ID_Continue}\u200c\u200d]|\\u(?:\{[\da-fA-F]{1,6}\}|[\da-fA-F]{4}))+/uy;

type Skip=(source:string,index:number,regex?:boolean,expression?:(index:number)=>number)=>number;

export function assetReferences(source:string,skipLiteral:Skip) {
  const hasAssets=source.includes('StudyVerseAssets') || source.includes('\\u');
  const methods=new Set<string>();
  const aliases=new Map<string,number>();
  let opaque=false,worker=false,probe=-1,wrappedProbe=-1,condition=-1,exported=-1;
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
  function member(end:number) {
    const op=next(end), optional=source.startsWith('?.',op);
    const i=optional ? next(op+2) : op;
    if (source[i]==='[') {
      const start=next(i+1), quote=source[start];
      if (quote!=="'" && quote!=='"') return;
      const name=nameAt(start+1);
      if (!name || source[identifier.lastIndex]!==quote) return;
      const close=next(identifier.lastIndex+1);
      if (source[close]===']') return {name,end:close+1};
    } else if (optional || source[i]==='.') {
      const name=nameAt(optional ? i : next(i+1));
      if (name) return {name,end:identifier.lastIndex};
    }
  }
  // Only discard a test when the reference itself cannot escape. E.g.
  // passing it to a function or indexing a parenthesized value stays opaque.
  function trackTest(name:string,index:number,end:number) {
    if (name==='typeof') {
      probe=next(end);
      if (source[probe]==='(') wrappedProbe=next(probe+1);
    } else if (name==='if' || name==='while') {
      const open=next(end);
      let prev=index-1;
      while (prev>=0 && /\s/.test(source[prev])) prev--;
      if (source[open]==='(' && source[prev]!=='.' && source[prev]!=='/') {
        condition=next(open+1);
        if (source[condition]==='!') condition=next(condition+1);
      }
    }
  }
  function use(end:number,index:number){
    const access=member(end);
    if (!access) {
      const op=next(end);
      if (index===probe && source[op]!=='[' && !source.startsWith('?.',op)) return;
      if (source[op]===')' && (index===condition ||
          (index===wrappedProbe && !['.','[','?'].includes(source[next(op+1)])))) return;
      if ((source.startsWith('&&',op) && source[op+2]!=='=') ||
          (source[op]==='?' && !['.','?'].includes(source[op+1]))) return;
      opaque=true;
      return;
    }
    methods.add(access.name);
    if (workerMethods.has(access.name)) {
      const call=next(access.end);
      if (source[call]==='(' || (source.startsWith('?.',call) && source[next(call+2)]==='(')) worker=true;
    }
  }
  // Accept const a = StudyVerseAssets and simple destructuring. Defaults,
  // rest, nested patterns and exports are intentionally left to the fallback.
  function binding(end:number) {
    const start=next(end);
    let i=start;
    const keys:string[]=[];
    let alias;
    if (source[i]==='{') {
      i=next(i+1);
      while (source[i]!=='}') {
        const key=nameAt(i);
        if (!key) return;
        keys.push(key);
        i=next(identifier.lastIndex);
        if (source[i]===':') {
          if (!nameAt(next(i+1))) return;
          i=next(identifier.lastIndex);
        }
        if (source[i]===',') i=next(i+1);
        else if (source[i]!=='}') return;
      }
      i=next(i+1);
    } else {
      alias=nameAt(i);
      if (!alias || globals.has(alias) || alias==='StudyVerseAssets') return;
      i=next(identifier.lastIndex);
    }
    if (source[i]!=='=') return;
    const rhs=nameAt(next(i+1));
    if (!rhs) return;
    i=identifier.lastIndex;
    if (globals.has(rhs)) {
      const path=member(i);
      if (path?.name!=='StudyVerseAssets') return;
      i=path.end;
    } else if (rhs!=='StudyVerseAssets') return;
    const after=next(i);
    if (after<source.length && !';,}'.includes(source[after]) &&
        (!/[\r\n]/.test(source.slice(i,after)) || '.?[('.includes(source[after]))) return;
    if (alias) aliases.set(alias,start);
    for (const key of keys) methods.add(key);
    return i;
  }
  function read(index:number) {
    const name=nameAt(index);
    if (!name) return index+1;
    const end=identifier.lastIndex;
    if (hasAssets || name==='typeof') trackTest(name,index,end);
    if (name==='export') exported=next(end);
    if (hasAssets && name==='const' && index!==exported) return binding(end) ?? end;
    if (name==='StudyVerseAssets') use(end,index);
    else if (globals.has(name)) {
      const access=member(end);
      if (access?.name==='StudyVerseAssets') {
        use(access.end,index);
        return access.end;
      }
      else if (!access && (index!==probe || source[next(end)]==='[' || source.startsWith('?.',next(end)))) opaque=true;
    }
    return end;
  }
  // Only modules with a local alias need a second scan. This includes uses
  // in functions declared before the binding and in template expressions.
  function reference(index:number) {
    const name=nameAt(index);
    if (!name) return index+1;
    const end=identifier.lastIndex;
    trackTest(name,index,end);
    if (aliases.has(name) && aliases.get(name)!==index) use(end,index);
    return end;
  }
  function result(){
    if (aliases.size) for (let i=0;i<source.length;) {
      const skip=skipLiteral(source,i,true,reference);
      i=skip>i ? skip : reference(i);
    }
    return {methods:opaque ? undefined : methods,worker};
  }
  return {read,result};
}
