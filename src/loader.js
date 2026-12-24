import fs from 'node:fs';
import path from 'node:path';
import { tokenize } from './lexer.js';
import { parse } from './parser.js';
import { BJPError } from './errors.js';

export const STD_MODULES = new Set(['math', 'fs', 'json', 'http', 'sys', 'web']);

/**
 * Loads entry source and recursively resolves relative `.bjp` file imports,
 * merging structs and functions into one compilation unit.
 */
export function loadProgram(entrySource, entryFile = '<input>') {
  const visited = new Set();
  const loading = new Set();
  const allStructs = [];
  const allFunctions = [];
  const stdImports = new Set();

  const isRealFile = entryFile !== '<input>' && entryFile !== '<test>' && entryFile !== '<repl>';
  const entryAbs = isRealFile ? path.resolve(entryFile) : entryFile;

  function processUnit(source, filePath, isEntry) {
    if (loading.has(filePath)) {
      throw new BJPError('Module', `Circular import detected involving '${filePath}'.`, filePath, 1, 1, source);
    }
    if (visited.has(filePath)) return;

    loading.add(filePath);
    const tokens = tokenize(source, filePath);
    const ast = parse(tokens, filePath, source);

    for (const imp of ast.imports) {
      if (imp.isStd) {
        if (!STD_MODULES.has(imp.name)) {
          throw new BJPError(
            'Module',
            `Unknown standard module '${imp.name}'. Available: ${Array.from(STD_MODULES).join(', ')}.`,
            filePath,
            imp.line,
            imp.col,
            source
          );
        }
        stdImports.add(imp.name);
        continue;
      }

      if (!isRealFile && filePath === entryFile) {
        // Resolve relative to current working directory when compiling virtual string
      }
      const baseDir = filePath.startsWith('<') ? process.cwd() : path.dirname(filePath);
      let targetPath = path.resolve(baseDir, imp.path);
      if (!fs.existsSync(targetPath) && !targetPath.endsWith('.bjp')) {
        targetPath += '.bjp';
      }
      if (!fs.existsSync(targetPath)) {
        throw new BJPError('Module', `Imported file not found: '${imp.path}'.`, filePath, imp.line, imp.col, source);
      }
      const depSource = fs.readFileSync(targetPath, 'utf8');
      processUnit(depSource, targetPath, false);
    }

    loading.delete(filePath);
    visited.add(filePath);

    for (const s of ast.structs) {
      s._file = filePath;
      s._source = source;
      allStructs.push(s);
    }
    for (const fn of ast.functions) {
      // Skip non-entry module 'main' functions so modules can include self-tests
      if (!isEntry && fn.name === 'main') continue;
      fn._file = filePath;
      fn._source = source;
      allFunctions.push(fn);
    }
  }

  processUnit(entrySource, entryAbs, true);

  return {
    kind: 'Program',
    stdImports: Array.from(stdImports),
    structs: allStructs,
    functions: allFunctions,
  };
}
