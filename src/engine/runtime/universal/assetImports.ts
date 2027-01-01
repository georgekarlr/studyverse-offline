import { parse, type AnyNode, type AssignmentProperty, type Identifier, type MemberExpression } from 'acorn';
import { forEachReference } from './liveBindings';
import type { TransformedJsModule } from './moduleGraphResolver';

const globals = new Set(['window','globalThis','self','defaultView']);
const workerMethods = new Set(['runWasm','createPhysicsWorker','createPhysicsPool']);
const inputDevices = new Set(['Keyboard','Mouse','TouchDevice','Controller']);
type Fn = Extract<AnyNode,{type:'FunctionDeclaration'|'FunctionExpression'|'ArrowFunctionExpression'}>;

function property(node:MemberExpression | AssignmentProperty) {
  const key=node.type==='Property' ? node.key : node.property;
  if (!node.computed && key.type==='Identifier') return key.name;
  if (key.type==='Literal' && typeof key.value==='string') return key.value;
}

// Resolve dependencies only while compiling. Nothing in this index escapes
// into the graph cache or into a guest. Import paths come from the same
// validated resolver as the module factories.
export function collectAssetUsage(
  reachable:readonly string[],
  sources:ReadonlyMap<string,{content:string}>,
  modules:ReadonlyMap<string,TransformedJsModule>
) {
  const methods=new Set<string>();
  let opaque=false, worker=false, referenced=false;
  const parents=new Map<AnyNode,AnyNode>();
  const bindings=new Map<Identifier,Identifier>();
  const reads=new Map<Identifier,Identifier[]>();
  const exportsByPath=new Map<string,Map<string,Identifier>>();
  const imports=new Map<Identifier,{path:string; name:string}>();
  const roots=new Map<AnyNode,boolean>();
  const indirect=new Set<Fn>();

  function index(node:AnyNode, parent?:AnyNode, fn?:Fn) {
    if (parent) parents.set(node,parent);
    if (node.type==='MemberExpression') {
      const key=property(node);
      // A window may come from a document or another helper. A literal
      // asset property still identifies the service without tracing its owner.
      if (key==='defaultView' || key==='StudyVerseAssets') roots.set(node,key==='defaultView');
    }
    if (node.type==='FunctionDeclaration' || node.type==='FunctionExpression') fn=node;
    if (fn && node.type==='Identifier' && (node.name==='arguments' || node.name==='eval')) indirect.add(fn);
    for (const child of Object.values(node)) {
      if (Array.isArray(child)) {
        for (const item of child) if (item?.type) index(item,node,fn);
      } else if (child?.type) index(child,node,fn);
    }
  }

  function inspect(path:string) {
    if (exportsByPath.has(path)) return exportsByPath.get(path)!;
    const names=new Map<string,Identifier>();
    exportsByPath.set(path,names);
    const module=modules.get(path);
    if (!module) return names;
    const source=sources.get(path)!.content;
    let program;
    try {
      program=parse(source,{ecmaVersion:'latest',sourceType:'module',allowReturnOutsideFunction:true});
    } catch {
      // The normal validation path reports invalid syntax. A partial editor
      // buffer cannot establish a safe subset.
      opaque=true;
      return names;
    }
    for (const stmt of program.body) {
      if (stmt.type==='ImportDeclaration') {
        const target=module.imports.find(i=>i.specifier===stmt.source.value)?.resolvedPath;
        if (target) for (const spec of stmt.specifiers) {
          if (spec.type==='ImportSpecifier' && spec.imported.type==='Identifier')
            imports.set(spec.local,{path:target,name:spec.imported.name});
        }
      } else if (stmt.type==='ExportNamedDeclaration') {
        const decl=stmt.declaration;
        if (decl?.type==='FunctionDeclaration' && decl.id) names.set(decl.id.name,decl.id);
        if (decl?.type==='VariableDeclaration' && decl.kind==='const')
          for (const d of decl.declarations) if (d.id.type==='Identifier') names.set(d.id.name,d.id);
      }
    }
    index(program);
    forEachReference(program,(id,decl)=>{
      if (decl) {
        bindings.set(id,decl);
        let uses=reads.get(decl);
        if (!uses) reads.set(decl,uses=[]);
        uses.push(id);
      } else if (id.name==='StudyVerseAssets' || globals.has(id.name)) roots.set(id,globals.has(id.name));
    });
    return names;
  }

  function constant(id:Identifier) {
    const decl=parents.get(id);
    if (decl?.type==='VariableDeclarator' && decl.id===id) {
      const statement=parents.get(decl);
      if (statement?.type==='VariableDeclaration' && statement.kind==='const') return decl.init;
    }
  }

  function callable(ref:AnyNode):Fn|undefined {
    if (ref.type!=='Identifier') return;
    let id=bindings.get(ref);
    if (!id) return;
    const imported=imports.get(id);
    if (imported) id=inspect(imported.path).get(imported.name);
    if (!id) return;
    const decl=parents.get(id);
    if (decl?.type==='FunctionDeclaration') {
      // A mutable or exported reference can be replaced outside the call.
      if (reads.get(id)?.some(r=>r!==ref && parents.get(r)?.type!=='CallExpression')) return;
      return decl;
    }
    const value=constant(id);
    if (value?.type==='ArrowFunctionExpression' || value?.type==='FunctionExpression') return value;
  }

  function staticReceiver(id:Identifier) {
    for (const ref of reads.get(id) ?? []) {
      const access=parents.get(ref);
      if (access?.type!=='MemberExpression' || access.object!==ref || !property(access)) return false;
      const use=parents.get(access);
      if (use?.type==='AssignmentExpression' || use?.type==='UpdateExpression' || use?.type==='UnaryExpression') return false;
    }
    return true;
  }

  function playCanvasConstructor(value:AnyNode) {
    if (value.type!=='NewExpression' || value.callee.type!=='Identifier') return;
    const id=bindings.get(value.callee), dep=id && imports.get(id);
    if (dep?.path==='__builtin:playcanvas') return dep.name;
  }

  function nativeInput(value:AnyNode,call?:AnyNode) {
    if (value.type==='Identifier') {
      const id=bindings.get(value), init=id && constant(id);
      if (!id || init?.type!=='NewExpression') return false;
      // A device may be passed into AppOptions after attachment. Accept
      // the first standalone call in its declaration block before it escapes.
      const statement=call && parents.get(call);
      const binding=parents.get(id), declaration=binding && parents.get(binding);
      const first=declaration && statement?.type==='ExpressionStatement' && reads.get(id)?.[0]===value &&
        parents.get(statement)===parents.get(declaration);
      if (!first && !staticReceiver(id)) return false;
      value=init;
    }
    const name=playCanvasConstructor(value);
    if (value.type!=='NewExpression' || !name || !inputDevices.has(name)) return false;
    // Controller forwards the target to its keyboard and mouse. Only
    // narrow a supplied options object when those are native devices too.
    if (name!=='Controller') return true;
    if (value.arguments[0]?.type==='SpreadElement') return false;
    const options=value.arguments[1];
    if (!options) return true;
    return options.type==='ObjectExpression' && options.properties.every(prop=>{
      if (prop.type!=='Property' || prop.kind!=='init' || prop.computed || prop.key.type!=='Identifier') return false;
      const key=prop.key.name;
      return key==='gamepads' || (key==='keyboard' && playCanvasConstructor(prop.value)==='Keyboard') ||
        (key==='mouse' && playCanvasConstructor(prop.value)==='Mouse');
    });
  }

  // A small factory can return a listener with its own cleanup state. Only
  // trust a single literal return and a receiver used for static reads.
  function returnedMethod(member:MemberExpression):Fn|undefined {
    const key=property(member);
    const id=member.object.type==='Identifier' && bindings.get(member.object);
    if (!key || !id) return;
    const init=constant(id);
    if (init?.type!=='CallExpression' || !staticReceiver(id)) return;
    const factory=callable(init.callee);
    if (factory?.body.type!=='BlockStatement') return;
    const statements=factory.body.body;
    const last=statements.at(-1);
    if (last?.type!=='ReturnStatement' || last.argument?.type!=='ObjectExpression') return;
    if (statements.slice(0,-1).some(s=>s.type!=='FunctionDeclaration' && s.type!=='VariableDeclaration' &&
      s.type!=='ExpressionStatement')) return;
    const props=last.argument.properties;
    if (props.some(p=>p.type!=='Property' || p.computed || p.kind!=='init')) return;
    const found=props.filter(p=>p.type==='Property' && p.key.type==='Identifier' && p.key.name===key);
    if (found.length===1 && found[0].type==='Property') return callable(found[0].value);
  }

  const seenGlobals=new Set<Identifier>(),seenAssets=new Set<Identifier>();
  function follow(id:Identifier, global:boolean) {
    const seen=global ? seenGlobals : seenAssets;
    if (seen.has(id)) return;
    seen.add(id);
    for (const ref of reads.get(id) ?? []) use(ref,global);
  }

  // Selecting a method only includes its implementation. Worker access
  // additionally requires a call through that method or a known binding.
  const workerBindings=new Set<Identifier>();
  function followWorker(pattern:AnyNode) {
    if (pattern.type==='AssignmentPattern') pattern=pattern.left;
    if (pattern.type!=='Identifier' || workerBindings.has(pattern)) return;
    workerBindings.add(pattern);
    for (const ref of reads.get(pattern) ?? []) workerUse(ref);
  }
  function workerUse(value:AnyNode) {
    if (worker) return;
    const parent=parents.get(value);
    if (parent?.type==='ChainExpression') return workerUse(parent);
    if (parent?.type==='CallExpression' && parent.callee===value) worker=true;
    if (parent?.type==='VariableDeclarator' && parent.init===value) {
      const declaration=parents.get(parent);
      if (declaration?.type==='VariableDeclaration' && declaration.kind==='const') followWorker(parent.id);
    }
  }

  // A default and an explicit argument flow into the same binding. Read
  // literal window keys like member accesses, including nested aliases of
  // the window or asset service. Rest and dynamic keys can expose anything.
  function bind(pattern:AnyNode, global:boolean, stable=true):void {
    if (pattern.type==='AssignmentPattern') return bind(pattern.left,global,stable);
    if (pattern.type==='Identifier' && stable) return follow(pattern,global);
    if (pattern.type!=='ObjectPattern') {opaque=true;return;}
    for (const prop of pattern.properties) {
      if (prop.type!=='Property') {opaque=true;continue;}
      const key=property(prop);
      if (!key) {opaque=true;continue;}
      if (!global) {
        methods.add(key);
        if (stable && workerMethods.has(key)) followWorker(prop.value);
      } else if (key==='StudyVerseAssets' || globals.has(key)) {
        if (key==='StudyVerseAssets') referenced=true;
        bind(prop.value,key!=='StudyVerseAssets',stable);
      } else {
        // An untracked nested object can lead back to a window, for
        // example through document.defaultView.
        const target=prop.value.type==='AssignmentPattern' ? prop.value.left : prop.value;
        if (target.type!=='Identifier') opaque=true;
      }
    }
  }

  // Trace values through known local parameters, including listener targets
  // and named project imports. Unknown calls, exports and dynamic indexing
  // retain every method, without granting permission to create workers.
  function use(node:AnyNode, global:boolean):void {
    const parent=parents.get(node);
    if (parent?.type==='ChainExpression') return use(parent,global);
    if (parent?.type==='MemberExpression' && parent.object===node) {
      const name=property(parent);
      if (!name) {opaque=true;return;}
      if (global) {
        if (globals.has(name) && !roots.has(parent)) use(parent,true);
        // A window can test for the service without ever reading its value.
        if (name==='hasOwnProperty') {
          const call=parents.get(parent);
          const key=call?.type==='CallExpression' && call.callee===parent ? call.arguments[0] : undefined;
          if (key?.type!=='Literal' || key.value==='StudyVerseAssets') referenced=true;
        }
      } else {
        methods.add(name);
        if (workerMethods.has(name)) workerUse(parent);
      }
      return;
    }
    if ((parent?.type==='UnaryExpression' && ['typeof','!'].includes(parent.operator)) ||
        (parent?.type==='LogicalExpression' && parent.operator==='&&' && parent.left===node) ||
        ((parent?.type==='IfStatement' || parent?.type==='ConditionalExpression' ||
          parent?.type==='WhileStatement') && parent.test===node)) return;
    if (parent?.type==='VariableDeclarator' && parent.init===node) {
      const decl=parents.get(parent);
      if (decl?.type==='VariableDeclaration' && parents.get(decl)?.type!=='ExportNamedDeclaration') {
        if (decl.kind==='const') return bind(parent.id,global);
        if (global && parent.id.type==='ObjectPattern') return bind(parent.id,true,false);
      }
    }
    if (parent?.type==='AssignmentPattern' && parent.right===node) {
      const fn=parents.get(parent);
      if ((fn?.type==='FunctionDeclaration' || fn?.type==='ArrowFunctionExpression' ||
           fn?.type==='FunctionExpression') && !indirect.has(fn)) return bind(parent.left,global);
    }
    if (global && parent?.type==='NewExpression' && parent.arguments[0]===node && nativeInput(parent)) return;
    if (global && parent?.type==='CallExpression' && parent.arguments[0]===node &&
        parent.callee.type==='MemberExpression' && property(parent.callee)==='attach' && nativeInput(parent.callee.object,parent)) {
      return;
    }
    if (parent?.type==='CallExpression' && parent.callee!==node) {
      const fn=parent.callee.type==='MemberExpression' ? returnedMethod(parent.callee) : callable(parent.callee);
      const pos=parent.arguments.findIndex(arg=>arg===node);
      if (fn && !indirect.has(fn) && pos>=0 && !parent.arguments.slice(0,pos).some(arg=>arg.type==='SpreadElement')) {
        const param=fn.params[pos];
        if (param) return bind(param,global);
      }
    }
    opaque=true;
  }

  for (const path of reachable) {
    if (modules.has(path) && /StudyVerseAssets|window|globalThis|self|defaultView|\\u/.test(sources.get(path)!.content))
      inspect(path);
  }
  for (const [root,global] of roots) {
    if (!global) referenced=true;
    use(root,global);
  }
  return {methods:opaque ? undefined : methods,worker,referenced};
}
