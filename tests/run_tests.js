import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile } from '../src/compiler.js';
import { loadProgram } from '../src/loader.js';
import { check } from '../src/checker.js';
import { generateNativeCpp } from '../src/native_codegen.js';
import { runWasm } from '../src/runtime.js';
import { findCppCompiler, runNative } from '../src/native_runner.js';
import { ReplSession } from '../src/repl.js';
import { BJPError } from '../src/errors.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function evalBJP(source, opts = {}) {
  const { wasm } = compile(source, opts.file ?? '<test>');
  const lines = [];
  const { exitResult } = await runWasm(wasm, {
    onOutput: (line) => lines.push(line),
    stdinLines: opts.stdinLines ?? null,
    cliArgs: opts.cliArgs ?? [],
  });
  return { lines, exitResult, wasmSize: wasm.length };
}

function expectCompileError(source, expectedPhase, messageMatch) {
  assert.throws(
    () => compile(source, '<test>'),
    (err) => {
      assert.ok(err instanceof BJPError, `Expected BJPError, got ${err}`);
      assert.equal(err.phase, expectedPhase);
      if (messageMatch) assert.match(err.rawMessage, messageMatch);
      return true;
    }
  );
}

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

test('Basic arithmetic, strings, bools, and print', async () => {
  const { lines } = await evalBJP(`
fn main():
    let x = 10
    let y = 3
    let ok = true and not false
    print("calc:", x + y, x * y, x / y, x % y, ok)
`);
  assert.deepEqual(lines, ['calc: 13 30 3 1 true']);
});

test('Rust-style immutability prevents reassigning let without mut', async () => {
  expectCompileError(
    `
fn main():
    let x = 5
    x = 6
`,
    'Safety',
    /immutable variable 'x'/
  );
});

test('Static type mismatch is caught at compile time', async () => {
  expectCompileError(
    `
fn main():
    let x: int = 3.14
`,
    'Type',
    /Type mismatch/
  );
});

test('Recursion (Fibonacci) and 64-bit integers', async () => {
  const { lines } = await evalBJP(`
fn fib(n: int) -> int:
    if n <= 1:
        return n
    return fib(n - 1) + fib(n - 2)

fn main():
    let big = 5_000_000_000
    print(fib(15), big + 1)
`);
  assert.deepEqual(lines, ['610 5000000001']);
});

test('For-range (.. and ..=), continue, and break', async () => {
  const { lines } = await evalBJP(`
fn main():
    let mut sum = 0
    for i in 1..=10:
        if i % 2 == 0:
            continue
        if i > 7:
            break
        sum += i
    print(sum)
`);
  assert.deepEqual(lines, ['16']);
});

test('Dynamic arrays: push, pop, growth, and for-each iteration', async () => {
  const { lines } = await evalBJP(`
fn main():
    let mut nums: int[] = []
    for i in 0..20:
        nums.push(i * 10)
    let last = nums.pop()
    let mut sum = 0
    for n in nums:
        sum += n
    print(len(nums), last, sum)
`);
  // last = 190, sum of 0..18 * 10 = 171 * 10 = 1710
  assert.deepEqual(lines, ['19 190 1710']);
});

test('Strings: concatenation, methods, indexing, for-each, and conversions', async () => {
  const { lines } = await evalBJP(`
fn main():
    let raw = "  hello bjp world  "
    let clean = raw.trim().upper()
    let parts = clean.split(" ")
    let joined = parts[0] + "-" + parts[1] + ":" + str(len(parts))
    let mut chars = ""
    for ch in "abc":
        chars = chars + "[" + ch + "]"
    print(joined, clean.contains("BJP"), substr(clean, 6, 3), parse_int("42") + 8, chars)
`);
  assert.deepEqual(lines, ['HELLO-BJP:3 true BJP 50 [a][b][c]']);
});

test('Structs: positional/named args, fields, methods, and mutability safety', async () => {
  const { lines } = await evalBJP(`
struct User:
    name: str
    mut age: int

    fn birthday(self) -> int:
        self.age += 1
        return self.age

    fn summary(self) -> str:
        return self.name + ":" + str(self.age)

fn main():
    let mut u1 = User("Debraj", 21)
    let u2 = User(age: 25, name: "Mitra")
    let next_age = u1.birthday()
    let mut users: User[] = []
    users.push(u1)
    users.push(u2)
    print(next_age, users[0].summary(), users[1].summary())
`);
  assert.deepEqual(lines, ['22 Debraj:22 Mitra:25']);

  // Immutable struct without mut field should fail mutation
  expectCompileError(
    `
struct Point:
    x: int
fn main():
    let p = Point(1)
    p.x = 2
`,
    'Safety',
    /immutable/
  );
});

test('Dictionaries: literals, get/set, has, delete, keys, and int keys', async () => {
  const { lines } = await evalBJP(`
fn main():
    let mut scores = {"a": 10, "b": 20}
    scores["c"] = 30
    let removed = scores.delete("b")
    let mut names = dict<int, str>()
    names[1] = "one"
    let ks = scores.keys()
    print(scores["a"], scores.get("missing", 99), scores.has("b"), removed, len(scores), len(ks), names[1])
`);
  assert.deepEqual(lines, ['10 99 false true 2 2 one']);
});

test('File I/O, JSON, Math, input(), and CLI args()', async () => {
  const tmpFile = path.join(os.tmpdir(), `bjp_test_${Date.now()}.txt`);
  try {
    const { lines } = await evalBJP(
      `
import math
import json
import fs

fn main():
    let user_in = input("Prompt: ")
    let ok = fs.write(${JSON.stringify(tmpFile)}, "line1")
    fs.append(${JSON.stringify(tmpFile)}, "\\nline2")
    let content = fs.read(${JSON.stringify(tmpFile)})
    let exists = fs.exists(${JSON.stringify(tmpFile)})

    let parsed = json.parse("{\\"lang\\":\\"BJP\\",\\"ver\\":2}")
    let d = {"name": "Debraj", "role": "dev"}
    let js = json.stringify(d)
    let a = args()
    print(user_in, ok, exists, content.replace("\\n", "|"), parsed["lang"], json.get(js, "role"), math.min(5, 2), a[0])
`,
      { stdinLines: ['hello-stdin'], cliArgs: ['--fast'] }
    );
    assert.deepEqual(lines, ['Prompt: hello-stdin true true line1|line2 BJP dev 2 --fast']);
  } finally {
    if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
  }
});

test('Multi-file import (examples/allrounder.bjp)', async () => {
  const entry = path.resolve(__dirname, '../examples/allrounder.bjp');
  const src = fs.readFileSync(entry, 'utf8');
  const { lines } = await evalBJP(src, { file: entry });
  assert.deepEqual(lines, [
    '=== BJP V0.5.0 ALL-ROUNDER ===',
    'Vector length: 5.0 | Combined x: 4.0',
    'Lang: Python',
    'Lang: Rust',
    'Lang: BJP',
    'BJP score: 100 | JSON: {"python":85,"rust":95,"bjp":100}',
    'cos(0): 1.0 | sin(0): 0.0',
  ]);
});

test('Interactive ReplSession preserves structs, functions, and variables', async () => {
  const repl = new ReplSession();
  await repl.evalSnippet('struct Box:\n    v: int\n    fn dbl(self) -> int:\n        return self.v * 2');
  await repl.evalSnippet('let mut x = 15');
  await repl.evalSnippet('x += 5');
  const res1 = await repl.evalSnippet('x * 2');
  const res2 = await repl.evalSnippet('Box(x).dbl()');
  assert.deepEqual(res1.outputs, ['40']);
  assert.deepEqual(res2.outputs, ['40']);
});

test('Out-of-bounds array access traps safely like Rust', async () => {
  const { wasm } = compile(
    `
fn main():
    let a = [10, 20, 30]
    print(a[5])
`,
    '<test>'
  );
  await assert.rejects(() => runWasm(wasm), /unreachable/);
});

test('Top-level script runs without fn main() boilerplate', async () => {
  const { lines } = await evalBJP(`
let name = "Debraj"
fn dbl(n: int) -> int:
    return n * 2
print("Hi", name, dbl(21))
`);
  assert.deepEqual(lines, ['Hi Debraj 42']);
});

test('Python-style f-strings and auto string+number concatenation', async () => {
  const { lines } = await evalBJP(`
let user = "Debraj"
let score = 95
print(f"Player {user} scored {score + 5}!")
print("Score: " + score + " | Pass: " + true)
`);
  assert.deepEqual(lines, ['Player Debraj scored 100!', 'Score: 95 | Pass: true']);
});

test('Auto int->float promotion in mixed math & smart empty [] / {} inference', async () => {
  const { lines } = await evalBJP(`
let a = 10 + 2.5
let mut items = []
items.push("first")
items.push("second")
let mut ages = {}
ages["Debraj"] = 21
print(a, len(items), items[1], ages["Debraj"])
`);
  assert.deepEqual(lines, ['12.5 2 second 21']);
});

test('Friendly error hint when Python def is used instead of fn', () => {
  expectCompileError(
    `
def hello():
    print("hi")
`,
    'Parser',
    /start with 'fn' instead of 'def'/i
  );
});

test('web module builds complete HTML/CSS pages purely in BJP', async () => {
  const { lines } = await evalBJP(`
import web
import http

let nav = web.navbar("BJP", "v0.5.0", ["Home|#top", "Docs|#docs"], "Download", "/dl.zip")
let body = web.section("docs", "Docs", "Learn BJP", "Quick guide", web.cards(["01|Fast|Wasm speed"]), false)
let html = web.page("BJP Site", nav, body)
let fileMarker = http.file("app.zip")
print(html.contains("<!DOCTYPE html>"), html.contains("Learn BJP"), fileMarker)
`);
  assert.deepEqual(lines, ['true true __BJP_SEND_FILE__:app.zip']);
});

test('Native --native backend generates C++20 and executes when a C++ compiler is available', () => {
  const nativeSrc = `
struct Counter:
    mut val: int
    fn inc(self, n: int):
        self.val += n

let c = Counter(10)
c.inc(5)
let mut xs = []
xs.push("BJP")
xs.push("Native")
let mut m = {}
m["ok"] = 99
let a = args()
print(f"{xs[0]}-{xs[1]}:{c.val}:{m['ok']}:{a[0]}")
`;

  // Always verify C++20 codegen output even without g++/clang++ installed
  const checked = check(loadProgram(nativeSrc, '<native-test>'), '<native-test>', nativeSrc);
  const cpp = generateNativeCpp(checked);
  assert.match(cpp, /#include <cctype>/);
  assert.match(cpp, /struct Counter/);
  assert.match(cpp, /__bjp_user_main/);

  let hasCompiler = false;
  try {
    findCppCompiler();
    hasCompiler = true;
  } catch {
    console.log('  \x1b[33mSKIP\x1b[0m Native binary execution (no g++/clang++ found; C++20 codegen verified)');
  }

  if (hasCompiler) {
    const res = runNative(nativeSrc, '<native-test>', { cliArgs: ['fast'], capture: true });
    assert.equal(res.stdout.trim(), 'BJP-Native:15:99:fast');
  }
});

async function runAll() {
  let passed = 0;
  for (const t of tests) {
    try {
      await t.fn();
      console.log(`  \x1b[32mPASS\x1b[0m ${t.name}`);
      passed++;
    } catch (err) {
      console.error(`  \x1b[31mFAIL\x1b[0m ${t.name}`);
      console.error(err);
      process.exitCode = 1;
    }
  }
  console.log(`\n${passed}/${tests.length} tests passed.`);
}

runAll();
