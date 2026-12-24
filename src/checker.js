import { BJPError } from './errors.js';
import { STD_MODULES } from './loader.js';

const PRIMITIVE_TYPES = new Set(['int', 'float', 'bool', 'str', 'void']);

const BUILTIN_NAMES = new Set([
  'print',
  'input',
  'alloc_int',
  'alloc_float',
  'alloc_bool',
  'alloc_str',
  'len',
  'push',
  'pop',
  'int',
  'float',
  'str',
  'bool',
  'parse_int',
  'parse_float',
  'sqrt',
  'sin',
  'cos',
  'pow',
  'floor',
  'ceil',
  'round',
  'abs',
  'min',
  'max',
  'rand_int',
  'rand_float',
  'clock_ms',
  'sleep_ms',
  'read_file',
  'write_file',
  'append_file',
  'file_exists',
  'args',
  'substr',
  'contains',
  'split',
  'trim',
  'upper',
  'lower',
  'replace',
  'starts_with',
  'ends_with',
  'json_parse',
  'json_stringify',
  'json_get',
  'http_get',
  'http_post',
  'http_serve',
  'http_file',
  'web_page',
  'web_navbar',
  'web_hero',
  'web_specs',
  'web_section',
  'web_cards',
  'web_compare',
  'web_code',
  'web_playground',
  'web_benchmarks',
  'web_footer',
  'web_html',
]);

export function isArrayType(t) {
  return typeof t === 'string' && t.endsWith('[]');
}

export function elemType(t) {
  return t.slice(0, -2);
}

export function isDictType(t) {
  return typeof t === 'string' && t.startsWith('dict<') && t.endsWith('>');
}

export function parseDictType(t) {
  const inner = t.slice(5, -1);
  let depth = 0;
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i];
    if (ch === '<') depth++;
    else if (ch === '>') depth--;
    else if (ch === ',' && depth === 0) {
      return { keyType: inner.slice(0, i), valType: inner.slice(i + 1) };
    }
  }
  return null;
}

/**
 * Static type & mutability checker for BJP v0.5.0.
 */
export function check(ast, file = '<input>', source = '') {
  const structs = new Map();
  const functions = new Map();

  // 1. Register Structs first
  for (const s of ast.structs ?? []) {
    const sFile = s._file ?? file;
    const sSrc = s._source ?? source;
    if (PRIMITIVE_TYPES.has(s.name) || BUILTIN_NAMES.has(s.name) || STD_MODULES.has(s.name)) {
      throw new BJPError('Type', `Invalid struct name '${s.name}' (conflicts with built-in).`, sFile, s.line, s.col, sSrc);
    }
    if (structs.has(s.name)) {
      throw new BJPError('Type', `Duplicate struct definition '${s.name}'.`, sFile, s.line, s.col, sSrc);
    }
    const fieldMap = new Map();
    s.fields.forEach((f, idx) => {
      if (fieldMap.has(f.name)) {
        throw new BJPError('Type', `Duplicate field '${f.name}' in struct '${s.name}'.`, sFile, f.line, f.col, sSrc);
      }
      fieldMap.set(f.name, { ...f, index: idx });
    });
    const methodMap = new Map();
    for (const m of s.methods) {
      if (methodMap.has(m.name)) {
        throw new BJPError('Type', `Duplicate method '${m.name}' in struct '${s.name}'.`, sFile, m.line, m.col, sSrc);
      }
      m._file = sFile;
      m._source = sSrc;
      methodMap.set(m.name, m);
    }
    structs.set(s.name, { ...s, fieldMap, methodMap });
  }

  function validateType(t, errFile, line, col, errSrc) {
    if (t === 'void') return;
    if (PRIMITIVE_TYPES.has(t)) return;
    if (structs.has(t)) return;
    if (isArrayType(t)) {
      const et = elemType(t);
      if (et === 'void') {
        throw new BJPError('Type', `Array cannot contain 'void'.`, errFile, line, col, errSrc);
      }
      validateType(et, errFile, line, col, errSrc);
      return;
    }
    if (isDictType(t)) {
      const parsed = parseDictType(t);
      if (!parsed) {
        throw new BJPError('Type', `Invalid dict type '${t}'.`, errFile, line, col, errSrc);
      }
      if (parsed.keyType !== 'str' && parsed.keyType !== 'int') {
        throw new BJPError('Type', `Dict keys must be 'str' or 'int', got '${parsed.keyType}'.`, errFile, line, col, errSrc);
      }
      if (parsed.valType === 'void') {
        throw new BJPError('Type', `Dict values cannot be 'void'.`, errFile, line, col, errSrc);
      }
      validateType(parsed.valType, errFile, line, col, errSrc);
      return;
    }
    throw new BJPError('Type', `Unknown type '${t}'.`, errFile, line, col, errSrc);
  }

  // Validate all struct fields & method signatures
  for (const s of structs.values()) {
    const sFile = s._file ?? file;
    const sSrc = s._source ?? source;
    for (const f of s.fields) {
      if (f.type === 'void') {
        throw new BJPError('Type', `Struct field '${f.name}' cannot be 'void'.`, sFile, f.line, f.col, sSrc);
      }
      validateType(f.type, sFile, f.line, f.col, sSrc);
    }
    for (const m of s.methods) {
      if (m.params.length === 0 || m.params[0].type !== s.name) {
        throw new BJPError('Type', `Method '${s.name}.${m.name}' must take 'self' as its first parameter.`, sFile, m.line, m.col, sSrc);
      }
      for (const p of m.params) validateType(p.type, sFile, p.line, p.col, sSrc);
      validateType(m.returnType, sFile, m.line, m.col, sSrc);
    }
  }

  // 2. Register Top-level Functions
  for (const fn of ast.functions) {
    const fFile = fn._file ?? file;
    const fSrc = fn._source ?? source;
    if (BUILTIN_NAMES.has(fn.name) || structs.has(fn.name)) {
      throw new BJPError('Type', `Function name '${fn.name}' conflicts with existing symbol.`, fFile, fn.line, fn.col, fSrc);
    }
    if (functions.has(fn.name)) {
      throw new BJPError('Type', `Duplicate function definition '${fn.name}'.`, fFile, fn.line, fn.col, fSrc);
    }
    for (const p of fn.params) {
      if (p.type === 'void') {
        throw new BJPError('Type', `Parameter '${p.name}' cannot have type 'void'.`, fFile, p.line, p.col, fSrc);
      }
      validateType(p.type, fFile, p.line, p.col, fSrc);
    }
    validateType(fn.returnType, fFile, fn.line, fn.col, fSrc);
    functions.set(fn.name, fn);
  }

  const mainFn = functions.get('main');
  if (!mainFn) {
    throw new BJPError('Type', "Program must define a 'fn main():' entry point.", file, 1, 1, source);
  }
  if (mainFn.params.length > 0) {
    throw new BJPError('Type', "'main' function cannot take parameters.", file, mainFn.line, mainFn.col, source);
  }

  // Flatten all functions (top-level + struct methods) for compilation
  const allMethods = [];
  for (const s of structs.values()) {
    for (const m of s.methods) {
      m.compiledName = `${s.name}__${m.name}`;
      allMethods.push(m);
    }
  }

  for (const fn of ast.functions) {
    fn.compiledName = fn.name;
    checkFunction(fn, functions, structs, validateType, fn._file ?? file, fn._source ?? source);
  }
  for (const m of allMethods) {
    checkFunction(m, functions, structs, validateType, m._file ?? file, m._source ?? source);
  }

  return { ast, structs, functions, allMethods };
}

function checkFunction(fn, functions, structs, validateType, file, source) {
  const scopes = [new Map()];
  const declare = (name, info) => {
    scopes[scopes.length - 1].set(name, info);
  };
  const lookup = (name) => {
    for (let i = scopes.length - 1; i >= 0; i--) {
      if (scopes[i].has(name)) return scopes[i].get(name);
    }
    return null;
  };
  const pushScope = () => scopes.push(new Map());
  const popScope = () => scopes.pop();

  for (const p of fn.params) {
    // Allow 'self' mutation if needed or follow let mut semantics
    declare(p.name, { type: p.type, mutable: p.name === 'self' });
  }

  let loopDepth = 0;

  function checkBlock(stmts) {
    pushScope();
    let guaranteedReturn = false;
    for (let i = 0; i < stmts.length; i++) {
      if (checkStmt(stmts[i], stmts.slice(i + 1))) guaranteedReturn = true;
    }
    popScope();
    return guaranteedReturn;
  }

  function tryInferSimple(node) {
    try {
      return inferExpr(node);
    } catch {
      return null;
    }
  }

  function inferEmptyCollectionHint(varName, isDict, followingStmts) {
    const queue = [...followingStmts];
    while (queue.length > 0) {
      const s = queue.shift();
      if (!s) continue;
      if (
        !isDict &&
        s.kind === 'ExprStmt' &&
        s.expr.kind === 'MethodCallExpr' &&
        s.expr.object.kind === 'Ident' &&
        s.expr.object.name === varName &&
        s.expr.method === 'push' &&
        s.expr.args.length === 1
      ) {
        const et = tryInferSimple(s.expr.args[0]);
        if (et) return `${et}[]`;
      }
      if (
        !isDict &&
        s.kind === 'ExprStmt' &&
        s.expr.kind === 'CallExpr' &&
        s.expr.callee === 'push' &&
        s.expr.args.length === 2 &&
        s.expr.args[0].kind === 'Ident' &&
        s.expr.args[0].name === varName
      ) {
        const et = tryInferSimple(s.expr.args[1]);
        if (et) return `${et}[]`;
      }
      if (
        s.kind === 'IndexAssignStmt' &&
        s.target.kind === 'Ident' &&
        s.target.name === varName
      ) {
        if (isDict) {
          const kt = tryInferSimple(s.index);
          const vt = tryInferSimple(s.value);
          if ((kt === 'str' || kt === 'int') && vt) return `dict<${kt},${vt}>`;
        } else {
          const vt = tryInferSimple(s.value);
          if (vt) return `${vt}[]`;
        }
      }
      if (s.thenBody) queue.push(...s.thenBody);
      if (s.elifs) s.elifs.forEach((e) => queue.push(...e.body));
      if (s.elseBody) queue.push(...s.elseBody);
      if (s.body) queue.push(...s.body);
    }
    return null;
  }

  function checkStmt(stmt, followingStmts = []) {
    switch (stmt.kind) {
      case 'LetStmt': {
        if (stmt.declaredType) {
          if (stmt.declaredType === 'void') {
            throw new BJPError('Type', `Variable '${stmt.name}' cannot have type 'void'.`, file, stmt.line, stmt.col, source);
          }
          validateType(stmt.declaredType, file, stmt.line, stmt.col, source);
        }
        let hintType = stmt.declaredType;
        if (!hintType && stmt.init.kind === 'ArrayLit' && stmt.init.elements.length === 0) {
          hintType = inferEmptyCollectionHint(stmt.name, false, followingStmts);
        } else if (!hintType && stmt.init.kind === 'DictLit' && stmt.init.entries.length === 0 && !stmt.init.explicitType) {
          hintType = inferEmptyCollectionHint(stmt.name, true, followingStmts);
        }
        const initType = inferExpr(stmt.init, hintType);
        if (initType === 'void') {
          throw new BJPError('Type', `Cannot assign 'void' value to '${stmt.name}'.`, file, stmt.line, stmt.col, source);
        }
        if (stmt.declaredType && stmt.declaredType !== initType) {
          if (stmt.declaredType === 'float' && initType === 'int') {
            stmt.init = {
              kind: 'CallExpr',
              callee: 'float',
              args: [stmt.init],
              argNames: [null],
              resolvedType: 'float',
              line: stmt.init.line,
              col: stmt.init.col,
            };
          } else {
            throw new BJPError(
              'Type',
              `Type mismatch for '${stmt.name}': expected '${stmt.declaredType}', got '${initType}'.`,
              file,
              stmt.line,
              stmt.col,
              source
            );
          }
        }
        const finalType = stmt.declaredType ?? initType;
        stmt.resolvedType = finalType;
        declare(stmt.name, { type: finalType, mutable: stmt.mutable });
        return false;
      }

      case 'AssignStmt': {
        const sym = lookup(stmt.name);
        if (!sym) {
          throw new BJPError(
            'Type',
            `Undefined variable '${stmt.name}'. Hint: create it first with 'let ${stmt.name} = ...' or 'let mut ${stmt.name} = ...'.`,
            file,
            stmt.line,
            stmt.col,
            source
          );
        }
        if (!sym.mutable) {
          throw new BJPError(
            'Safety',
            `Cannot assign to immutable variable '${stmt.name}'. Hint: declare it with 'let mut ${stmt.name} = ...'.`,
            file,
            stmt.line,
            stmt.col,
            source
          );
        }
        const valType = inferExpr(stmt.value, sym.type);
        if (sym.type !== valType) {
          throw new BJPError('Type', `Cannot assign '${valType}' to '${stmt.name}' of type '${sym.type}'.`, file, stmt.line, stmt.col, source);
        }
        if (stmt.op !== '=' && sym.type !== 'int' && sym.type !== 'float') {
          throw new BJPError('Type', `Compound assignment '${stmt.op}' only supports 'int' or 'float'.`, file, stmt.line, stmt.col, source);
        }
        stmt.resolvedType = sym.type;
        return false;
      }

      case 'IndexAssignStmt': {
        const targetType = inferExpr(stmt.target);
        if (isArrayType(targetType)) {
          const idxType = inferExpr(stmt.index);
          if (idxType !== 'int') {
            throw new BJPError('Type', `Array index must be 'int', got '${idxType}'.`, file, stmt.line, stmt.col, source);
          }
          const et = elemType(targetType);
          const valType = inferExpr(stmt.value, et);
          if (valType !== et) {
            throw new BJPError('Type', `Array element type mismatch: expected '${et}', got '${valType}'.`, file, stmt.line, stmt.col, source);
          }
          if (stmt.op !== '=' && et !== 'int' && et !== 'float') {
            throw new BJPError('Type', `Compound assignment '${stmt.op}' only supports 'int' or 'float'.`, file, stmt.line, stmt.col, source);
          }
          stmt.targetKind = 'array';
          stmt.resolvedType = et;
          return false;
        }
        if (isDictType(targetType)) {
          const { keyType, valType } = parseDictType(targetType);
          const idxType = inferExpr(stmt.index);
          if (idxType !== keyType) {
            throw new BJPError('Type', `Dict key type mismatch: expected '${keyType}', got '${idxType}'.`, file, stmt.line, stmt.col, source);
          }
          const vt = inferExpr(stmt.value, valType);
          if (vt !== valType) {
            throw new BJPError('Type', `Dict value type mismatch: expected '${valType}', got '${vt}'.`, file, stmt.line, stmt.col, source);
          }
          if (stmt.op !== '=') {
            throw new BJPError('Type', `Dict index assignment only supports '='.`, file, stmt.line, stmt.col, source);
          }
          stmt.targetKind = 'dict';
          stmt.keyType = keyType;
          stmt.resolvedType = valType;
          return false;
        }
        throw new BJPError('Type', `Cannot index-assign into type '${targetType}'.`, file, stmt.line, stmt.col, source);
      }

      case 'MemberAssignStmt': {
        const objType = inferExpr(stmt.object);
        const structDef = structs.get(objType);
        if (!structDef) {
          throw new BJPError('Type', `Cannot assign field '${stmt.property}' on non-struct type '${objType}'.`, file, stmt.line, stmt.col, source);
        }
        const field = structDef.fieldMap.get(stmt.property);
        if (!field) {
          throw new BJPError('Type', `Struct '${objType}' has no field '${stmt.property}'.`, file, stmt.line, stmt.col, source);
        }
        if (stmt.object.kind === 'Ident') {
          const sym = lookup(stmt.object.name);
          if (sym && !sym.mutable && !field.mutable) {
            throw new BJPError(
              'Safety',
              `Cannot mutate field '${stmt.property}' on immutable '${stmt.object.name}'. Hint: use 'let mut ${stmt.object.name} = ...'.`,
              file,
              stmt.line,
              stmt.col,
              source
            );
          }
        }
        const valType = inferExpr(stmt.value, field.type);
        if (valType !== field.type) {
          throw new BJPError('Type', `Field '${stmt.property}' expects '${field.type}', got '${valType}'.`, file, stmt.line, stmt.col, source);
        }
        if (stmt.op !== '=' && field.type !== 'int' && field.type !== 'float') {
          throw new BJPError('Type', `Compound assignment '${stmt.op}' only supports 'int' or 'float'.`, file, stmt.line, stmt.col, source);
        }
        stmt.structName = objType;
        stmt.fieldIndex = field.index;
        stmt.resolvedType = field.type;
        return false;
      }

      case 'IfStmt': {
        const condType = inferExpr(stmt.cond);
        if (condType !== 'bool') {
          throw new BJPError('Type', `If condition must be 'bool', got '${condType}'.`, file, stmt.line, stmt.col, source);
        }
        let allReturn = checkBlock(stmt.thenBody);
        for (const elif of stmt.elifs) {
          const ec = inferExpr(elif.cond);
          if (ec !== 'bool') {
            throw new BJPError('Type', `Elif condition must be 'bool', got '${ec}'.`, file, elif.cond.line, elif.cond.col, source);
          }
          if (!checkBlock(elif.body)) allReturn = false;
        }
        if (stmt.elseBody) {
          if (!checkBlock(stmt.elseBody)) allReturn = false;
        } else {
          allReturn = false;
        }
        return allReturn;
      }

      case 'WhileStmt': {
        const condType = inferExpr(stmt.cond);
        if (condType !== 'bool') {
          throw new BJPError('Type', `While condition must be 'bool', got '${condType}'.`, file, stmt.line, stmt.col, source);
        }
        loopDepth++;
        checkBlock(stmt.body);
        loopDepth--;
        return false;
      }

      case 'ForRangeStmt': {
        const startType = inferExpr(stmt.start);
        const endType = inferExpr(stmt.end);
        if (startType !== 'int' || endType !== 'int') {
          throw new BJPError('Type', `For-range bounds must be 'int', got '${startType}..${endType}'.`, file, stmt.line, stmt.col, source);
        }
        pushScope();
        declare(stmt.varName, { type: 'int', mutable: false });
        loopDepth++;
        for (const s of stmt.body) checkStmt(s);
        loopDepth--;
        popScope();
        return false;
      }

      case 'ForEachStmt': {
        const colType = inferExpr(stmt.collection);
        let itemType;
        if (isArrayType(colType)) {
          itemType = elemType(colType);
          stmt.iterKind = 'array';
        } else if (colType === 'str') {
          itemType = 'str';
          stmt.iterKind = 'str';
        } else {
          throw new BJPError('Type', `Cannot iterate over type '${colType}' in 'for' loop.`, file, stmt.line, stmt.col, source);
        }
        stmt.itemType = itemType;
        pushScope();
        declare(stmt.varName, { type: itemType, mutable: false });
        loopDepth++;
        for (const s of stmt.body) checkStmt(s);
        loopDepth--;
        popScope();
        return false;
      }

      case 'BreakStmt':
      case 'ContinueStmt': {
        if (loopDepth === 0) {
          throw new BJPError('Safety', `'${stmt.kind === 'BreakStmt' ? 'break' : 'continue'}' used outside of a loop.`, file, stmt.line, stmt.col, source);
        }
        return false;
      }

      case 'ReturnStmt': {
        if (stmt.value === null) {
          if (fn.returnType !== 'void') {
            throw new BJPError('Type', `Function '${fn.name}' must return '${fn.returnType}', found empty return.`, file, stmt.line, stmt.col, source);
          }
          stmt.resolvedType = 'void';
          return true;
        }
        const valType = inferExpr(stmt.value, fn.returnType);
        if (valType !== fn.returnType) {
          throw new BJPError('Type', `Return type mismatch in '${fn.name}': expected '${fn.returnType}', got '${valType}'.`, file, stmt.line, stmt.col, source);
        }
        stmt.resolvedType = valType;
        return true;
      }

      case 'ExprStmt': {
        inferExpr(stmt.expr);
        return false;
      }
    }
    return false;
  }

  function inferExpr(expr, expectedType = null) {
    let type;
    switch (expr.kind) {
      case 'IntLit':
        type = 'int';
        break;
      case 'FloatLit':
        type = 'float';
        break;
      case 'BoolLit':
        type = 'bool';
        break;
      case 'StrLit':
        type = 'str';
        break;
      case 'Ident': {
        const sym = lookup(expr.name);
        if (!sym) {
          throw new BJPError('Type', `Undefined variable '${expr.name}'.`, file, expr.line, expr.col, source);
        }
        type = sym.type;
        break;
      }
      case 'ArrayLit': {
        if (expr.elements.length === 0) {
          if (expectedType && isArrayType(expectedType)) {
            type = expectedType;
            break;
          }
          throw new BJPError(
            'Type',
            "Cannot infer type of empty array '[]'. Annotate it (e.g. 'let mut xs: int[] = []') or use 'alloc_int(n)'.",
            file,
            expr.line,
            expr.col,
            source
          );
        }
        const hintElem = expectedType && isArrayType(expectedType) ? elemType(expectedType) : null;
        const firstType = inferExpr(expr.elements[0], hintElem);
        if (firstType === 'void') {
          throw new BJPError('Type', `Array cannot hold 'void'.`, file, expr.line, expr.col, source);
        }
        for (let i = 1; i < expr.elements.length; i++) {
          const et = inferExpr(expr.elements[i], firstType);
          if (et !== firstType) {
            throw new BJPError('Type', `Array elements must all be '${firstType}', got '${et}'.`, file, expr.elements[i].line, expr.elements[i].col, source);
          }
        }
        type = `${firstType}[]`;
        break;
      }
      case 'DictLit': {
        if (expr.explicitType) {
          validateType(expr.explicitType, file, expr.line, expr.col, source);
          type = expr.explicitType;
          break;
        }
        if (expr.entries.length === 0) {
          if (expectedType && isDictType(expectedType)) {
            type = expectedType;
            break;
          }
          throw new BJPError(
            'Type',
            "Cannot infer type of empty dict '{}'. Use 'dict<str, int>()' or annotate 'let d: dict<str, int> = {}'.",
            file,
            expr.line,
            expr.col,
            source
          );
        }
        const hintDict = expectedType && isDictType(expectedType) ? parseDictType(expectedType) : null;
        const firstK = inferExpr(expr.entries[0].key, hintDict?.keyType);
        const firstV = inferExpr(expr.entries[0].value, hintDict?.valType);
        if (firstK !== 'str' && firstK !== 'int') {
          throw new BJPError('Type', `Dict keys must be 'str' or 'int', got '${firstK}'.`, file, expr.entries[0].key.line, expr.entries[0].key.col, source);
        }
        for (let i = 1; i < expr.entries.length; i++) {
          const kt = inferExpr(expr.entries[i].key, firstK);
          const vt = inferExpr(expr.entries[i].value, firstV);
          if (kt !== firstK || vt !== firstV) {
            throw new BJPError('Type', `Dict entries must all have type (${firstK}, ${firstV}), got (${kt}, ${vt}).`, file, expr.line, expr.col, source);
          }
        }
        type = `dict<${firstK},${firstV}>`;
        break;
      }
      case 'IndexExpr': {
        const targetType = inferExpr(expr.target);
        if (isArrayType(targetType)) {
          const idxType = inferExpr(expr.index);
          if (idxType !== 'int') {
            throw new BJPError('Type', `Array index must be 'int', got '${idxType}'.`, file, expr.line, expr.col, source);
          }
          expr.targetKind = 'array';
          type = elemType(targetType);
        } else if (targetType === 'str') {
          const idxType = inferExpr(expr.index);
          if (idxType !== 'int') {
            throw new BJPError('Type', `String index must be 'int', got '${idxType}'.`, file, expr.line, expr.col, source);
          }
          expr.targetKind = 'str';
          type = 'str';
        } else if (isDictType(targetType)) {
          const { keyType, valType } = parseDictType(targetType);
          const idxType = inferExpr(expr.index);
          if (idxType !== keyType) {
            throw new BJPError('Type', `Dict key must be '${keyType}', got '${idxType}'.`, file, expr.line, expr.col, source);
          }
          expr.targetKind = 'dict';
          expr.keyType = keyType;
          type = valType;
        } else {
          throw new BJPError('Type', `Cannot index into type '${targetType}'.`, file, expr.line, expr.col, source);
        }
        break;
      }
      case 'MemberExpr': {
        const objType = inferExpr(expr.object);
        const structDef = structs.get(objType);
        if (!structDef) {
          throw new BJPError('Type', `Type '${objType}' has no property '${expr.property}'.`, file, expr.line, expr.col, source);
        }
        const field = structDef.fieldMap.get(expr.property);
        if (!field) {
          throw new BJPError('Type', `Struct '${objType}' has no field '${expr.property}'.`, file, expr.line, expr.col, source);
        }
        expr.structName = objType;
        expr.fieldIndex = field.index;
        type = field.type;
        break;
      }
      case 'MethodCallExpr': {
        type = inferMethodCall(expr);
        break;
      }
      case 'UnaryExpr': {
        const ot = inferExpr(expr.operand);
        if (expr.op === '-') {
          if (ot !== 'int' && ot !== 'float') {
            throw new BJPError('Type', `Unary '-' requires numeric operand, got '${ot}'.`, file, expr.line, expr.col, source);
          }
          type = ot;
        } else if (expr.op === 'not') {
          if (ot !== 'bool') {
            throw new BJPError('Type', `Unary 'not' requires 'bool' operand, got '${ot}'.`, file, expr.line, expr.col, source);
          }
          type = 'bool';
        }
        break;
      }
      case 'BinaryExpr': {
        let lt = inferExpr(expr.left);
        let rt = inferExpr(expr.right);

        // Auto-promote int <-> float in mixed numeric operations
        if (lt === 'int' && rt === 'float') {
          expr.left = { kind: 'CallExpr', callee: 'float', args: [expr.left], argNames: [null], resolvedType: 'float', line: expr.line, col: expr.col };
          lt = 'float';
        } else if (lt === 'float' && rt === 'int') {
          expr.right = { kind: 'CallExpr', callee: 'float', args: [expr.right], argNames: [null], resolvedType: 'float', line: expr.line, col: expr.col };
          rt = 'float';
        }

        if (expr.op === 'and' || expr.op === 'or') {
          if (lt !== 'bool' || rt !== 'bool') {
            throw new BJPError('Type', `Logical '${expr.op}' requires 'bool' operands, got '${lt}' and '${rt}'.`, file, expr.line, expr.col, source);
          }
          type = 'bool';
        } else if (expr.op === '==' || expr.op === '!=') {
          if (lt !== rt || lt === 'void') {
            throw new BJPError('Type', `Cannot compare '${lt}' and '${rt}' with '${expr.op}'.`, file, expr.line, expr.col, source);
          }
          type = 'bool';
        } else if (['<', '<=', '>', '>='].includes(expr.op)) {
          if (lt !== rt || (lt !== 'int' && lt !== 'float')) {
            throw new BJPError('Type', `Operator '${expr.op}' requires matching 'int' or 'float' operands, got '${lt}' and '${rt}'.`, file, expr.line, expr.col, source);
          }
          type = 'bool';
        } else if (expr.op === '%') {
          if (lt !== 'int' || rt !== 'int') {
            throw new BJPError('Type', `Modulo '%' requires 'int' operands, got '${lt}' and '${rt}'.`, file, expr.line, expr.col, source);
          }
          type = 'int';
        } else if (expr.op === '+' && (lt === 'str' || rt === 'str')) {
          const canStr = (t) => t === 'str' || t === 'int' || t === 'float' || t === 'bool';
          if (!canStr(lt) || !canStr(rt)) {
            throw new BJPError('Type', `Cannot concatenate '${lt}' and '${rt}' with '+'.`, file, expr.line, expr.col, source);
          }
          if (lt !== 'str') {
            expr.left = { kind: 'CallExpr', callee: 'str', args: [expr.left], argNames: [null], resolvedType: 'str', line: expr.line, col: expr.col };
          }
          if (rt !== 'str') {
            expr.right = { kind: 'CallExpr', callee: 'str', args: [expr.right], argNames: [null], resolvedType: 'str', line: expr.line, col: expr.col };
          }
          type = 'str';
        } else {
          if (lt !== rt || (lt !== 'int' && lt !== 'float')) {
            throw new BJPError(
              'Type',
              `Operator '${expr.op}' requires matching operands, got '${lt}' and '${rt}'.`,
              file,
              expr.line,
              expr.col,
              source
            );
          }
          type = lt;
        }
        break;
      }
      case 'CallExpr': {
        type = inferCall(expr);
        break;
      }
    }
    expr.resolvedType = type;
    return type;
  }

  function inferMethodCall(expr) {
    // Check if object is a stdlib namespace (math.sin, fs.read, json.parse, http.get, sys.args)
    if (expr.object.kind === 'Ident' && !lookup(expr.object.name) && STD_MODULES.has(expr.object.name)) {
      const mod = expr.object.name;
      const m = expr.method;
      const map = {
        math: {
          sqrt: 'sqrt', sin: 'sin', cos: 'cos', pow: 'pow',
          floor: 'floor', ceil: 'ceil', round: 'round', abs: 'abs',
          min: 'min', max: 'max', rand_int: 'rand_int', rand_float: 'rand_float',
        },
        fs: { read: 'read_file', write: 'write_file', append: 'append_file', exists: 'file_exists' },
        json: { parse: 'json_parse', stringify: 'json_stringify', get: 'json_get' },
        http: { get: 'http_get', post: 'http_post', serve: 'http_serve', file: 'http_file' },
        sys: { args: 'args', sleep: 'sleep_ms', clock: 'clock_ms', input: 'input' },
        web: {
          page: 'web_page',
          navbar: 'web_navbar',
          hero: 'web_hero',
          specs: 'web_specs',
          section: 'web_section',
          cards: 'web_cards',
          compare: 'web_compare',
          code: 'web_code',
          playground: 'web_playground',
          benchmarks: 'web_benchmarks',
          footer: 'web_footer',
          html: 'web_html',
        },
      };
      const mapped = map[mod]?.[m];
      if (!mapped) {
        throw new BJPError('Type', `Module '${mod}' has no function '${m}'.`, file, expr.line, expr.col, source);
      }
      expr.dispatchKind = 'builtin';
      expr.resolvedBuiltin = mapped;
      return inferBuiltinCall(mapped, expr.args, expr);
    }

    const objType = inferExpr(expr.object);
    const m = expr.method;
    const args = expr.args;

    if (isArrayType(objType)) {
      const et = elemType(objType);
      if (m === 'push') {
        if (args.length !== 1) throw new BJPError('Type', "'arr.push(val)' expects 1 argument.", file, expr.line, expr.col, source);
        const vt = inferExpr(args[0], et);
        if (vt !== et) throw new BJPError('Type', `'push' expected '${et}', got '${vt}'.`, file, args[0].line, args[0].col, source);
        expr.dispatchKind = 'array_push';
        expr.elemType = et;
        return 'void';
      }
      if (m === 'pop') {
        if (args.length !== 0) throw new BJPError('Type', "'arr.pop()' expects 0 arguments.", file, expr.line, expr.col, source);
        expr.dispatchKind = 'array_pop';
        expr.elemType = et;
        return et;
      }
      if (m === 'len') {
        if (args.length !== 0) throw new BJPError('Type', "'arr.len()' expects 0 arguments.", file, expr.line, expr.col, source);
        expr.dispatchKind = 'array_len';
        return 'int';
      }
      throw new BJPError('Type', `Array '${objType}' has no method '${m}'.`, file, expr.line, expr.col, source);
    }

    if (objType === 'str') {
      const strMethods = {
        len: [[], 'int', 'str_len'],
        upper: [[], 'str', 'upper'],
        lower: [[], 'str', 'lower'],
        trim: [[], 'str', 'trim'],
        contains: [['str'], 'bool', 'contains'],
        starts_with: [['str'], 'bool', 'starts_with'],
        ends_with: [['str'], 'bool', 'ends_with'],
        split: [['str'], 'str[]', 'split'],
        substr: [['int', 'int'], 'str', 'substr'],
        replace: [['str', 'str'], 'str', 'replace'],
      };
      const spec = strMethods[m];
      if (!spec) throw new BJPError('Type', `'str' has no method '${m}'.`, file, expr.line, expr.col, source);
      const [expectedArgs, retType, builtinName] = spec;
      if (args.length !== expectedArgs.length) {
        throw new BJPError('Type', `'str.${m}' expects ${expectedArgs.length} argument(s), got ${args.length}.`, file, expr.line, expr.col, source);
      }
      for (let i = 0; i < args.length; i++) {
        const at = inferExpr(args[i]);
        if (at !== expectedArgs[i]) {
          throw new BJPError('Type', `Argument ${i + 1} of 'str.${m}' expects '${expectedArgs[i]}', got '${at}'.`, file, args[i].line, args[i].col, source);
        }
      }
      expr.dispatchKind = 'str_method';
      expr.resolvedBuiltin = builtinName;
      return retType;
    }

    if (isDictType(objType)) {
      const { keyType, valType } = parseDictType(objType);
      if (m === 'has' || m === 'delete') {
        if (args.length !== 1) throw new BJPError('Type', `'dict.${m}' expects 1 key argument.`, file, expr.line, expr.col, source);
        const kt = inferExpr(args[0]);
        if (kt !== keyType) throw new BJPError('Type', `'dict.${m}' expected '${keyType}', got '${kt}'.`, file, args[0].line, args[0].col, source);
        expr.dispatchKind = m === 'has' ? 'dict_has' : 'dict_delete';
        expr.keyType = keyType;
        return 'bool';
      }
      if (m === 'get') {
        if (args.length !== 2) throw new BJPError('Type', "'dict.get(key, default)' expects 2 arguments.", file, expr.line, expr.col, source);
        const kt = inferExpr(args[0]);
        const dt = inferExpr(args[1], valType);
        if (kt !== keyType) throw new BJPError('Type', `Dict key expects '${keyType}', got '${kt}'.`, file, args[0].line, args[0].col, source);
        if (dt !== valType) throw new BJPError('Type', `Dict default value expects '${valType}', got '${dt}'.`, file, args[1].line, args[1].col, source);
        expr.dispatchKind = 'dict_get_default';
        expr.keyType = keyType;
        expr.valType = valType;
        return valType;
      }
      if (m === 'keys') {
        if (args.length !== 0) throw new BJPError('Type', "'dict.keys()' expects 0 arguments.", file, expr.line, expr.col, source);
        expr.dispatchKind = 'dict_keys';
        expr.keyType = keyType;
        return `${keyType}[]`;
      }
      if (m === 'len') {
        if (args.length !== 0) throw new BJPError('Type', "'dict.len()' expects 0 arguments.", file, expr.line, expr.col, source);
        expr.dispatchKind = 'dict_len';
        return 'int';
      }
      throw new BJPError('Type', `Dict '${objType}' has no method '${m}'.`, file, expr.line, expr.col, source);
    }

    const structDef = structs.get(objType);
    if (structDef) {
      const methodFn = structDef.methodMap.get(m);
      if (!methodFn) {
        throw new BJPError('Type', `Struct '${objType}' has no method '${m}'.`, file, expr.line, expr.col, source);
      }
      const userParams = methodFn.params.slice(1);
      if (args.length !== userParams.length) {
        throw new BJPError('Type', `Method '${objType}.${m}' expects ${userParams.length} argument(s), got ${args.length}.`, file, expr.line, expr.col, source);
      }
      for (let i = 0; i < args.length; i++) {
        const at = inferExpr(args[i], userParams[i].type);
        if (at !== userParams[i].type) {
          throw new BJPError('Type', `Argument ${i + 1} of '${objType}.${m}' expects '${userParams[i].type}', got '${at}'.`, file, args[i].line, args[i].col, source);
        }
      }
      expr.dispatchKind = 'struct_method';
      expr.compiledCallee = methodFn.compiledName;
      return methodFn.returnType;
    }

    throw new BJPError('Type', `Type '${objType}' has no method '${m}'.`, file, expr.line, expr.col, source);
  }

  function inferCall(expr) {
    const { callee, args, argNames } = expr;

    // 1. Struct Construction
    if (structs.has(callee)) {
      const s = structs.get(callee);
      if (args.length !== s.fields.length) {
        throw new BJPError(
          'Type',
          `Struct '${callee}' has ${s.fields.length} field(s), got ${args.length} argument(s).`,
          file,
          expr.line,
          expr.col,
          source
        );
      }
      const ordered = new Array(s.fields.length);
      const hasNamed = argNames?.some((n) => n !== null);
      if (hasNamed) {
        for (let i = 0; i < args.length; i++) {
          const fname = argNames[i];
          if (!fname) {
            throw new BJPError('Type', `Cannot mix positional and named arguments in '${callee}(...)'.`, file, args[i].line, args[i].col, source);
          }
          const field = s.fieldMap.get(fname);
          if (!field) {
            throw new BJPError('Type', `Struct '${callee}' has no field '${fname}'.`, file, args[i].line, args[i].col, source);
          }
          if (ordered[field.index] !== undefined) {
            throw new BJPError('Type', `Duplicate field '${fname}' in '${callee}(...)'.`, file, args[i].line, args[i].col, source);
          }
          const vt = inferExpr(args[i], field.type);
          if (vt !== field.type) {
            throw new BJPError('Type', `Field '${fname}' expects '${field.type}', got '${vt}'.`, file, args[i].line, args[i].col, source);
          }
          ordered[field.index] = args[i];
        }
      } else {
        for (let i = 0; i < args.length; i++) {
          const field = s.fields[i];
          const vt = inferExpr(args[i], field.type);
          if (vt !== field.type) {
            throw new BJPError('Type', `Field '${field.name}' expects '${field.type}', got '${vt}'.`, file, args[i].line, args[i].col, source);
          }
          ordered[i] = args[i];
        }
      }
      expr.isStructConstruct = true;
      expr.orderedArgs = ordered;
      return callee;
    }

    // 2. Built-ins
    if (BUILTIN_NAMES.has(callee)) {
      return inferBuiltinCall(callee, args, expr);
    }

    // 3. User-defined functions
    const targetFn = functions.get(callee);
    if (!targetFn) {
      throw new BJPError('Type', `Undefined function or struct '${callee}'.`, file, expr.line, expr.col, source);
    }
    if (args.length !== targetFn.params.length) {
      throw new BJPError(
        'Type',
        `Function '${callee}' expects ${targetFn.params.length} argument(s), got ${args.length}.`,
        file,
        expr.line,
        expr.col,
        source
      );
    }
    for (let i = 0; i < args.length; i++) {
      const argType = inferExpr(args[i], targetFn.params[i].type);
      if (argType !== targetFn.params[i].type) {
        throw new BJPError(
          'Type',
          `Argument ${i + 1} of '${callee}' expects '${targetFn.params[i].type}', got '${argType}'.`,
          file,
          args[i].line,
          args[i].col,
          source
        );
      }
    }
    return targetFn.returnType;
  }

  function inferBuiltinCall(callee, args, expr) {
    const checkArgCount = (n, msg) => {
      if (args.length !== n) {
        throw new BJPError('Type', msg ?? `'${callee}()' expects ${n} argument(s), got ${args.length}.`, file, expr.line, expr.col, source);
      }
    };
    const checkArg = (idx, expected) => {
      const t = inferExpr(args[idx]);
      if (t !== expected) {
        throw new BJPError('Type', `'${callee}()' argument ${idx + 1} expects '${expected}', got '${t}'.`, file, args[idx].line, args[idx].col, source);
      }
      return t;
    };

    switch (callee) {
      case 'print':
        for (const a of args) {
          const t = inferExpr(a);
          if (t === 'void') throw new BJPError('Type', "Cannot print 'void'.", file, a.line, a.col, source);
        }
        return 'void';

      case 'input':
        if (args.length > 1) throw new BJPError('Type', "'input()' expects 0 or 1 string prompt.", file, expr.line, expr.col, source);
        if (args.length === 1) checkArg(0, 'str');
        return 'str';

      case 'alloc_int':
      case 'alloc_float':
      case 'alloc_bool':
      case 'alloc_str':
        checkArgCount(1);
        checkArg(0, 'int');
        return `${callee.slice(6)}[]`;

      case 'len': {
        checkArgCount(1);
        const t = inferExpr(args[0]);
        if (!isArrayType(t) && t !== 'str' && !isDictType(t)) {
          throw new BJPError('Type', `'len()' expects array, str, or dict, got '${t}'.`, file, args[0].line, args[0].col, source);
        }
        return 'int';
      }

      case 'push': {
        checkArgCount(2);
        const arrT = inferExpr(args[0]);
        if (!isArrayType(arrT)) throw new BJPError('Type', `'push()' expects an array, got '${arrT}'.`, file, args[0].line, args[0].col, source);
        const et = elemType(arrT);
        const vt = inferExpr(args[1], et);
        if (vt !== et) throw new BJPError('Type', `'push()' expected '${et}', got '${vt}'.`, file, args[1].line, args[1].col, source);
        expr.elemType = et;
        return 'void';
      }

      case 'pop': {
        checkArgCount(1);
        const arrT = inferExpr(args[0]);
        if (!isArrayType(arrT)) throw new BJPError('Type', `'pop()' expects an array, got '${arrT}'.`, file, args[0].line, args[0].col, source);
        const et = elemType(arrT);
        expr.elemType = et;
        return et;
      }

      case 'int':
      case 'parse_int': {
        checkArgCount(1);
        const at = inferExpr(args[0]);
        if (at !== 'int' && at !== 'float' && at !== 'bool' && at !== 'str') {
          throw new BJPError('Type', `Cannot convert '${at}' to 'int'.`, file, args[0].line, args[0].col, source);
        }
        return 'int';
      }

      case 'float':
      case 'parse_float': {
        checkArgCount(1);
        const at = inferExpr(args[0]);
        if (at !== 'int' && at !== 'float' && at !== 'str') {
          throw new BJPError('Type', `Cannot convert '${at}' to 'float'.`, file, args[0].line, args[0].col, source);
        }
        return 'float';
      }

      case 'str': {
        checkArgCount(1);
        const at = inferExpr(args[0]);
        if (at !== 'int' && at !== 'float' && at !== 'bool' && at !== 'str') {
          throw new BJPError('Type', `Cannot convert '${at}' to 'str'.`, file, args[0].line, args[0].col, source);
        }
        return 'str';
      }

      case 'bool': {
        checkArgCount(1);
        const at = inferExpr(args[0]);
        if (at !== 'int' && at !== 'bool' && at !== 'str') {
          throw new BJPError('Type', `Cannot convert '${at}' to 'bool'.`, file, args[0].line, args[0].col, source);
        }
        return 'bool';
      }

      case 'sqrt':
      case 'sin':
      case 'cos':
      case 'floor':
      case 'ceil':
      case 'round':
        checkArgCount(1);
        checkArg(0, 'float');
        return 'float';

      case 'pow':
        checkArgCount(2);
        checkArg(0, 'float');
        checkArg(1, 'float');
        return 'float';

      case 'abs': {
        checkArgCount(1);
        const at = inferExpr(args[0]);
        if (at !== 'int' && at !== 'float') throw new BJPError('Type', `'abs()' expects 'int' or 'float'.`, file, args[0].line, args[0].col, source);
        return at;
      }

      case 'min':
      case 'max': {
        checkArgCount(2);
        const t0 = inferExpr(args[0]);
        const t1 = inferExpr(args[1]);
        if (t0 !== t1 || (t0 !== 'int' && t0 !== 'float')) {
          throw new BJPError('Type', `'${callee}()' expects two matching 'int' or 'float' arguments.`, file, expr.line, expr.col, source);
        }
        return t0;
      }

      case 'rand_int':
        checkArgCount(2);
        checkArg(0, 'int');
        checkArg(1, 'int');
        return 'int';

      case 'rand_float':
      case 'clock_ms':
        checkArgCount(0);
        return 'float';

      case 'sleep_ms':
        checkArgCount(1);
        checkArg(0, 'int');
        return 'void';

      case 'read_file':
        checkArgCount(1);
        checkArg(0, 'str');
        return 'str';

      case 'write_file':
      case 'append_file':
        checkArgCount(2);
        checkArg(0, 'str');
        checkArg(1, 'str');
        return 'bool';

      case 'file_exists':
        checkArgCount(1);
        checkArg(0, 'str');
        return 'bool';

      case 'args':
        checkArgCount(0);
        return 'str[]';

      case 'substr':
        checkArgCount(3);
        checkArg(0, 'str');
        checkArg(1, 'int');
        checkArg(2, 'int');
        return 'str';

      case 'contains':
      case 'starts_with':
      case 'ends_with':
        checkArgCount(2);
        checkArg(0, 'str');
        checkArg(1, 'str');
        return 'bool';

      case 'split':
        checkArgCount(2);
        checkArg(0, 'str');
        checkArg(1, 'str');
        return 'str[]';

      case 'trim':
      case 'upper':
      case 'lower':
        checkArgCount(1);
        checkArg(0, 'str');
        return 'str';

      case 'replace':
        checkArgCount(3);
        checkArg(0, 'str');
        checkArg(1, 'str');
        checkArg(2, 'str');
        return 'str';

      case 'json_parse':
        checkArgCount(1);
        checkArg(0, 'str');
        return 'dict<str,str>';

      case 'json_stringify': {
        checkArgCount(1);
        const dt = inferExpr(args[0]);
        if (!isDictType(dt)) throw new BJPError('Type', `'json_stringify()' expects a dict, got '${dt}'.`, file, args[0].line, args[0].col, source);
        expr.dictValType = parseDictType(dt).valType;
        return 'str';
      }

      case 'json_get':
        checkArgCount(2);
        checkArg(0, 'str');
        checkArg(1, 'str');
        return 'str';

      case 'http_get':
        checkArgCount(1);
        checkArg(0, 'str');
        return 'str';

      case 'http_post':
        checkArgCount(2);
        checkArg(0, 'str');
        checkArg(1, 'str');
        return 'str';

      case 'http_serve': {
        checkArgCount(2);
        checkArg(0, 'int');
        checkArg(1, 'str');
        if (args[1].kind === 'StrLit') {
          const handlerFn = functions.get(args[1].value);
          if (!handlerFn) {
            throw new BJPError('Type', `HTTP handler function '${args[1].value}' is not defined.`, file, args[1].line, args[1].col, source);
          }
          if (
            handlerFn.params.length !== 2 ||
            handlerFn.params[0].type !== 'str' ||
            handlerFn.params[1].type !== 'str' ||
            handlerFn.returnType !== 'str'
          ) {
            throw new BJPError(
              'Type',
              `HTTP handler '${args[1].value}' must have signature: fn ${args[1].value}(method: str, path: str) -> str`,
              file,
              args[1].line,
              args[1].col,
              source
            );
          }
        }
        return 'void';
      }

      case 'http_file':
        checkArgCount(1);
        checkArg(0, 'str');
        return 'str';

      case 'web_page':
        checkArgCount(3);
        checkArg(0, 'str'); checkArg(1, 'str'); checkArg(2, 'str');
        return 'str';

      case 'web_navbar':
        checkArgCount(5);
        checkArg(0, 'str'); checkArg(1, 'str'); checkArg(2, 'str[]'); checkArg(3, 'str'); checkArg(4, 'str');
        return 'str';

      case 'web_hero':
        checkArgCount(8);
        for (let i = 0; i < 8; i++) checkArg(i, 'str');
        return 'str';

      case 'web_specs':
      case 'web_cards':
      case 'web_benchmarks':
        checkArgCount(1);
        checkArg(0, 'str[]');
        return 'str';

      case 'web_section':
        checkArgCount(6);
        for (let i = 0; i < 5; i++) checkArg(i, 'str');
        checkArg(5, 'bool');
        return 'str';

      case 'web_compare':
      case 'web_footer':
      case 'web_html':
        checkArgCount(3);
        checkArg(0, 'str'); checkArg(1, 'str'); checkArg(2, 'str');
        return 'str';

      case 'web_code':
        checkArgCount(2);
        checkArg(0, 'str'); checkArg(1, 'str');
        return 'str';

      case 'web_playground':
        checkArgCount(0);
        return 'str';
    }
    return 'void';
  }

  const returned = checkBlock(fn.body);
  if (fn.returnType !== 'void' && !returned) {
    throw new BJPError(
      'Type',
      `Function '${fn.name}' returns '${fn.returnType}' but not all code paths return a value.`,
      file,
      fn.line,
      fn.col,
      source
    );
  }
}
