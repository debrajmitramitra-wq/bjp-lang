import readline from 'node:readline';
import { compile } from './compiler.js';
import { runWasm } from './runtime.js';
import { BJPError } from './errors.js';

const MARKER = '__BJP_REPL_EVAL_START__';

/**
 * Stateful interactive BJP REPL session.
 * Maintains top-level structs/functions and persistent variable state across lines.
 */
export class ReplSession {
  constructor() {
    this.defs = [];      // struct / fn / import blocks
    this.stmts = [];     // stateful statements kept across turns
  }

  reset() {
    this.defs = [];
    this.stmts = [];
  }

  async evalSnippet(snippet) {
    const trimmed = snippet.trim();
    if (!trimmed) return { outputs: [] };

    // 1. Top-level struct, fn, or import block
    if (/^(fn|struct|import|from)\b/.test(trimmed)) {
      const candidateDefs = [...this.defs, snippet];
      const testProgram = `${candidateDefs.join('\n\n')}\n\nfn main():\n    let __ok = true\n`;
      compile(testProgram, '<repl>');
      this.defs.push(snippet);
      return { outputs: [], defined: true };
    }

    // 2. Statements or expressions inside fn main():
    const indented = (code) =>
      code
        .split(/\r?\n/)
        .map((l) => (l.trim() ? '    ' + l : ''))
        .join('\n');

    const historyBlock = this.stmts.map((s) => indented(s)).join('\n');
    const buildProg = (bodyLine) => {
      const defsStr = this.defs.join('\n\n');
      return [
        defsStr,
        'fn main():',
        historyBlock,
        `    print("${MARKER}")`,
        indented(bodyLine),
      ]
        .filter(Boolean)
        .join('\n');
    };

    // Try direct statement first; if bare non-void expression, try print(expr)
    let compiled;
    let isBareExpr = false;
    const isLikelyStmt =
      /^(let|if|elif|else|while|for|return|print)\b/.test(trimmed) ||
      trimmed.includes('\n') ||
      /^[^=]*\s(\+=|-=|\*=|\/=|=)\s/.test(trimmed);

    if (!isLikelyStmt && !trimmed.startsWith('print(')) {
      try {
        compiled = compile(buildProg(`print(${trimmed})`), '<repl>');
        isBareExpr = true;
      } catch {
        compiled = compile(buildProg(snippet), '<repl>');
      }
    } else {
      compiled = compile(buildProg(snippet), '<repl>');
    }

    const allOut = [];
    await runWasm(compiled.wasm, {
      onOutput: (line) => allOut.push(line),
    });

    const markIdx = allOut.indexOf(MARKER);
    const outputs = markIdx >= 0 ? allOut.slice(markIdx + 1) : allOut;

    // Persist state-mutating statements (skip pure print/expression queries)
    if (!isBareExpr && !trimmed.startsWith('print(')) {
      this.stmts.push(snippet);
    }

    return { outputs };
  }
}

export async function startRepl() {
  const session = new ReplSession();
  console.log('\x1b[1mBJP v0.5.0 Interactive REPL\x1b[0m (Boundless JIT Programming)');
  console.log('Type BJP code, expressions (e.g. 2 + 3), or .help / .clear / .exit\n');

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    prompt: 'bjp> ',
  });

  let blockLines = [];
  let inBlock = false;

  rl.prompt();

  rl.on('line', async (line) => {
    const trimmed = line.trim();

    if (!inBlock && trimmed.startsWith('.')) {
      if (trimmed === '.exit' || trimmed === '.quit') {
        rl.close();
        return;
      }
      if (trimmed === '.clear') {
        session.reset();
        console.log('Session cleared.');
      } else if (trimmed === '.help') {
        console.log('Commands: .help, .clear, .exit');
        console.log('Multi-line blocks (fn/struct/if/for): end with a blank line.');
      } else {
        console.log(`Unknown REPL command '${trimmed}'. Try .help`);
      }
      rl.prompt();
      return;
    }

    if (!inBlock && trimmed.endsWith(':')) {
      inBlock = true;
      blockLines = [line];
      rl.setPrompt('...> ');
      rl.prompt();
      return;
    }

    if (inBlock) {
      if (trimmed === '') {
        inBlock = false;
        rl.setPrompt('bjp> ');
        const snippet = blockLines.join('\n');
        blockLines = [];
        await runSnippet(snippet);
      } else {
        blockLines.push(line);
      }
      rl.prompt();
      return;
    }

    if (trimmed) {
      await runSnippet(line);
    }
    rl.prompt();
  });

  async function runSnippet(snippet) {
    try {
      const res = await session.evalSnippet(snippet);
      for (const out of res.outputs) console.log(out);
      if (res.defined) console.log('\x1b[90m(defined)\x1b[0m');
    } catch (err) {
      if (err instanceof BJPError) console.error(err.format());
      else console.error(`\x1b[31merror\x1b[0m: ${err.message}`);
    }
  }

  return new Promise((resolve) => rl.on('close', resolve));
}
