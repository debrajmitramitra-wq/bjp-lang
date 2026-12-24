import readline from 'node:readline';
import { compile } from './compiler.js';
import { runWasm } from './runtime.js';
import { BJPError } from './errors.js';

const LESSONS = [
  {
    title: 'Lesson 1: One-Line Hello World (No Boilerplate)',
    explain:
      'In BJP v0.5.0, you do not even need fn main(): for quick scripts!\nJust write print(...) directly.',
    task: 'Type: print("Hello BJP!")',
    hint: 'print("Hello BJP!")',
    verify: (src, out) => src.includes('print(') && out.length > 0,
  },
  {
    title: 'Lesson 2: Variables (let vs let mut) & f-strings',
    explain:
      'Use "let" for fixed values, and "let mut" for values that change.\nUse f"..." to put variables directly inside strings!',
    task: 'Create a variable "name" and print f"Hi {name}"',
    hint: 'let name = "Debraj"\nprint(f"Hi {name}")',
    verify: (src, out) => src.includes('let ') && out.some((l) => l.trim().length > 0),
  },
  {
    title: 'Lesson 3: Easy Loops (for i in 1..=5:)',
    explain:
      'Use "for i in 1..=5:" to loop from 1 to 5 (remember 4 spaces of indentation inside the loop!).',
    task: 'Loop 1..=5 and print each number (or their sum).',
    hint: 'for i in 1..=5:\n    print(i)',
    verify: (src, out) => src.includes('for ') && out.length >= 1,
  },
  {
    title: 'Lesson 4: Smart Lists (No Type Annotations Needed!)',
    explain:
      'Write "let mut items = []" and push anything into it — BJP infers the list type automatically!',
    task: 'Make a list, push 2 items, and print len(items).',
    hint: 'let mut items = []\nitems.push("Python")\nitems.push("BJP")\nprint(len(items))',
    verify: (src, out) => src.includes('.push(') && out.length > 0,
  },
  {
    title: 'Lesson 5: Functions & Structs',
    explain:
      'Write reusable functions with "fn name(x: int) -> int:" and compile straight to WebAssembly speed!',
    task: 'Define fn double(n: int) -> int: and print(double(21))',
    hint: 'fn double(n: int) -> int:\n    return n * 2\nprint(double(21))',
    verify: (src, out) => src.includes('fn ') && out.some((l) => l.includes('42')),
  },
];

export async function startLearn() {
  console.log('\x1b[1m=== Welcome to BJP Interactive School (v0.5.0) ===\x1b[0m');
  console.log('Learn BJP in 5 tiny hands-on lessons! Commands: .hint, .skip, .quit\n');

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const ask = (q) => new Promise((res) => rl.question(q, res));

  for (let i = 0; i < LESSONS.length; i++) {
    const lesson = LESSONS[i];
    console.log(`\x1b[33m${lesson.title}\x1b[0m`);
    console.log(lesson.explain);
    console.log(`\x1b[36mTask:\x1b[0m ${lesson.task}`);
    console.log('\x1b[90m(Enter lines of code; submit an empty line to run!)\x1b[0m');

    while (true) {
      const lines = [];
      while (true) {
        const line = await ask(lines.length === 0 ? 'code> ' : '....> ');
        const trimmed = line.trim();
        if (lines.length === 0 && trimmed === '.quit') {
          console.log('Bye! Run `bjp learn` anytime to continue.');
          rl.close();
          return;
        }
        if (lines.length === 0 && trimmed === '.hint') {
          console.log('\x1b[32mHint:\x1b[0m\n' + lesson.hint);
          continue;
        }
        if (lines.length === 0 && trimmed === '.skip') {
          lines.push('__SKIP__');
          break;
        }
        if (trimmed === '' && lines.length > 0) break;
        if (trimmed !== '') lines.push(line);
      }

      if (lines[0] === '__SKIP__') {
        console.log('Skipped.\n');
        break;
      }

      const src = lines.join('\n');
      try {
        const { wasm, compileMs } = compile(src, '<learn>');
        const { outputLines } = await runWasm(wasm, {
          onOutput: (l) => console.log('  \x1b[32m->\x1b[0m ' + l),
        });
        if (lesson.verify(src, outputLines)) {
          console.log(`\x1b[32mAwesome! Passed in ${compileMs.toFixed(2)}ms (.wasm ${wasm.length}B)\x1b[0m\n`);
          break;
        }
        console.log('\x1b[33mNice! Try completing the lesson task (or type .hint).\x1b[0m');
      } catch (err) {
        console.error(err instanceof BJPError ? err.format() : err.message);
      }
    }
  }

  console.log('\x1b[1;32mCongratulations! You finished all 5 BJP lessons!\x1b[0m');
  rl.close();
}
