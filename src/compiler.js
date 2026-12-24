import { loadProgram } from './loader.js';
import { check } from './checker.js';
import { generateWasm } from './codegen.js';

/**
 * Full BJP v0.5.0 compilation pipeline:
 * Source (+ module imports) -> AST -> Type/Safety Check -> Raw Wasm Binary
 */
export function compile(source, file = '<input>') {
  const t0 = performance.now();
  const ast = loadProgram(source, file);
  const checked = check(ast, file, source);
  const wasm = generateWasm(checked);
  const compileMs = performance.now() - t0;
  return { wasm, ast, checked, compileMs };
}
