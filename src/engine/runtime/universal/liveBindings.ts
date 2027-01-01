import { parse, type AnyNode, type Identifier, type Pattern } from 'acorn';

type Scope = {
  parent?: Scope;
  functionScope?: boolean;
  parameters?: ReadonlyMap<string,Identifier>;
  locals?: Map<string,Identifier>;
};
type Reference = { id: Identifier; scope: Scope; shorthand: boolean };
export type SourceEdit = { start: number; end: number; text: string };

// Inspect author code before import lowering adds its own private loader
// references. Local bindings and property names such as ctx.module are fine.
const commonJsNames = new Set(['require', 'module', 'exports']);
export function commonJsReference(source: string): number | undefined {
  if (!/\b(?:require|module|exports)\b|\\u/.test(source)) return;
  const program = parse(source, {ecmaVersion:'latest', sourceType:'module', allowReturnOutsideFunction:true});
  let first: number | undefined;
  forEachReference(program, (id, declaration) => {
    if (!declaration) first ??= id.start;
  }, commonJsNames);
  return first;
}

// Only the compiler parses module bodies. Keep the original text, including
// strings, comments and template quasis, and rewrite just live references.
// Resolve after collecting declarations so hoisting and block shadowing also
// apply to uses that precede the declaration.
export function resolveLiveBindings(code: string, bindings: ReadonlyMap<string, string>) {
  const edits: SourceEdit[] = [], used = new Set<string>();
  if (!bindings.size) return { edits, used };
  const program = parse(code, {
    ecmaVersion: 'latest', sourceType: 'script', allowReturnOutsideFunction: true,
  });

  forEachReference(program, (id, declaration, shorthand) => {
    if (declaration) return;
    const value = bindings.get(id.name)!;
    used.add(value);
    edits.push({ start:id.start, end:id.end, text:shorthand ? `${id.name}: ${value}` : value });
  }, bindings);
  return { edits, used };
}

// Share lexical resolution with asset analysis. A declaration node identifies
// one binding even when multiple scopes use the same local name.
export function forEachReference(
  program: AnyNode,
  callback: (id: Identifier, declaration: Identifier | undefined, shorthand: boolean) => void,
  names?: Pick<ReadonlySet<string>, 'has'>
) {
  const references: Reference[] = [];
  function declare(scope: Scope, id: Identifier) {
    // A hoisted var with a parameter's name retains its incoming value.
    // Keep body-only vars out of the scope used by default expressions.
    if (scope.parameters?.has(id.name)) return;
    if (!names || names.has(id.name)) (scope.locals ??= new Map()).set(id.name,id);
  }

  function pattern(node: Pattern, target: Scope, scope: Scope) {
    switch (node.type) {
      case 'Identifier': return declare(target, node);
      case 'AssignmentPattern':
        pattern(node.left, target, scope);
        return visit(node.right, scope);
      case 'RestElement': return pattern(node.argument, target, scope);
      case 'ObjectPattern':
        for (const prop of node.properties) {
          if (prop.type === 'RestElement') pattern(prop.argument, target, scope);
          else {
            if (prop.computed) visit(prop.key, scope);
            pattern(prop.value, target, scope);
          }
        }
        return;
      case 'ArrayPattern':
        for (const item of node.elements) if (item) pattern(item, target, scope);
        return;
      case 'MemberExpression': return visit(node, scope);
    }
  }

  function visit(node: AnyNode, scope: Scope, shorthand = false): void {
    switch (node.type) {
      case 'Identifier':
        if (!names || names.has(node.name)) references.push({ id:node, scope, shorthand });
        return;
      case 'ImportDeclaration':
        for (const specifier of node.specifiers) declare(scope,specifier.local);
        return;
      case 'ExportNamedDeclaration':
        if (node.declaration) visit(node.declaration,scope);
        else if (!node.source) for (const specifier of node.specifiers) visit(specifier.local,scope);
        return;
      case 'Literal': case 'TemplateElement': case 'MetaProperty':
      case 'BreakStatement': case 'ContinueStatement':
        return;
      case 'LabeledStatement': return visit(node.body, scope);
      case 'MemberExpression':
        visit(node.object, scope);
        if (node.computed) visit(node.property, scope);
        return;
      case 'Property': case 'PropertyDefinition': case 'MethodDefinition':
        if (node.computed) visit(node.key, scope);
        if (node.value) visit(node.value, scope, node.type === 'Property' && node.shorthand);
        return;
      case 'VariableDeclaration': {
        let target = scope;
        if (node.kind === 'var') while (target.parent && !target.functionScope) target = target.parent;
        for (const decl of node.declarations) {
          pattern(decl.id, target, scope);
          if (decl.init) visit(decl.init, scope);
        }
        return;
      }
      case 'FunctionDeclaration': case 'FunctionExpression': case 'ArrowFunctionExpression': {
        if (node.type === 'FunctionDeclaration' && node.id) declare(scope, node.id);
        if (node.type === 'FunctionExpression' && node.id) {
          scope = { parent:scope };
          declare(scope, node.id);
        }
        const params: Scope = { parent:scope };
        for (const param of node.params) pattern(param, params, params);
        return visit(node.body, { parent:params, functionScope:true, parameters:params.locals });
      }
      case 'ClassDeclaration': case 'ClassExpression':
        if (node.type === 'ClassDeclaration' && node.id) declare(scope, node.id);
        scope = { parent:scope };
        if (node.id) declare(scope, node.id);
        if (node.superClass) visit(node.superClass, scope);
        return visit(node.body, scope);
      case 'CatchClause':
        scope = { parent:scope };
        if (node.param) pattern(node.param, scope, scope);
        return visit(node.body, scope);
      case 'SwitchStatement':
        visit(node.discriminant, scope);
        scope = { parent:scope };
        for (const branch of node.cases) visit(branch, scope);
        return;
      case 'StaticBlock':
        scope = { parent:scope, functionScope:true };
        break;
      case 'BlockStatement': case 'ForStatement': case 'ForInStatement': case 'ForOfStatement':
        scope = { parent:scope };
        break;
    }
    // Acorn nodes have no parent links. Remaining children, including nested
    // template expressions, are evaluated in the current lexical scope.
    for (const child of Object.values(node)) {
      if (Array.isArray(child)) {
        for (const item of child) if (item?.type) visit(item, scope);
      } else if (child?.type) visit(child, scope);
    }
  }

  visit(program, { functionScope:true });
  for (const { id, scope, shorthand } of references) {
    let owner: Scope | undefined = scope;
    while (owner && !owner.locals?.has(id.name)) owner = owner.parent;
    callback(id,owner?.locals?.get(id.name),shorthand);
  }
}

// The opaque factory differs only in the compiler-emitted module IDs.
// Never rewrite a similar looking string in the author's source.
export function applyEdits(code: string, edits: SourceEdit[]) {
  if (!edits.length) return code;
  let offset = 0, result = '';
  for (const edit of edits.sort((a,b)=>a.start-b.start)) {
    result += code.slice(offset, edit.start) + edit.text;
    offset = edit.end;
  }
  return result + code.slice(offset);
}
