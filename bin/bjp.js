#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { compile } from '../src/compiler.js';
import { runWasm } from '../src/runtime.js';
import { startRepl } from '../src/repl.js';
import { startLearn } from '../src/learn.js';
import { buildNative, runNative } from '../src/native_runner.js';
import { BJPError } from '../src/errors.js';

const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const VERSION = pkg.version;

function printHelp() {
  console.log(`
\x1b[1mBJP — Boundless JIT Programming\x1b[0m (v${VERSION})
Python-style ergonomics + Rust-style safety -> WebAssembly (.wasm) & Native Binary

Usage:
  bjp run <file.bjp> [--native] [args...]   Compile & run (.wasm default, or --native C++20 -O3)
  bjp build <file.bjp> [--native] [out]     Build standalone .wasm or native binary
  bjp check <file.bjp>                      Type-check and safety-check without running
  bjp repl                                  Start interactive BJP REPL shell
  bjp learn                                 Start interactive 5-step beginner tutorial
  bjp bench                                 Run live BJP (.wasm + --native) vs Python 3 benchmark
  bjp version                               Show version
  bjp help                                  Show this help
`);
}

function readSource(filePath) {
  const abs = path.resolve(filePath);
  if (!fs.existsSync(abs)) {
    console.error(`\x1b[31merror\x1b[0m: File not found: ${abs}`);
    process.exit(1);
  }
  return { abs, source: fs.readFileSync(abs, 'utf8') };
}

async function cmdRun(filePath, rawArgs = []) {
  const isNative = rawArgs.includes('--native');
  const cliArgs = rawArgs.filter((a) => a !== '--native');
  const { abs, source } = readSource(filePath);

  if (isNative) {
    const { compileMs, runMs, bytes } = runNative(source, abs, { cliArgs });
    console.log(
      `\x1b[90m[bjp-native] compiled ${bytes} bytes native binary in ${compileMs.toFixed(2)}ms | executed in ${runMs.toFixed(2)}ms\x1b[0m`
    );
    return;
  }

  const { wasm, compileMs } = compile(source, abs);
  const { runMs } = await runWasm(wasm, { cliArgs });
  console.log(
    `\x1b[90m[bjp] compiled ${wasm.length} bytes .wasm in ${compileMs.toFixed(2)}ms | executed in ${runMs.toFixed(2)}ms\x1b[0m`
  );
}

function cmdBuild(filePath, rawArgs = []) {
  const isNative = rawArgs.includes('--native');
  const rest = rawArgs.filter((a) => a !== '--native');
  const outPath = rest[0];
  const { abs, source } = readSource(filePath);

  if (isNative) {
    const nativeExt = process.platform === 'win32' ? '.exe' : '';
    const target = outPath ? path.resolve(outPath) : abs.replace(/\.bjp$/i, '') + nativeExt;
    const { exePath, compileMs, bytes } = buildNative(source, abs, target);
    console.log(`\x1b[32m[bjp-native]\x1b[0m Built ${exePath} (${bytes} bytes) in ${compileMs.toFixed(2)}ms`);
    return;
  }

  const { wasm, compileMs } = compile(source, abs);
  const target = outPath ? path.resolve(outPath) : abs.replace(/\.bjp$/i, '') + '.wasm';
  fs.writeFileSync(target, wasm);
  console.log(`\x1b[32m[bjp]\x1b[0m Built ${target} (${wasm.length} bytes) in ${compileMs.toFixed(2)}ms`);
}

function cmdCheck(filePath) {
  const { abs, source } = readSource(filePath);
  const { compileMs } = compile(source, abs);
  console.log(`\x1b[32m[bjp]\x1b[0m Check passed with 0 errors (${compileMs.toFixed(2)}ms)`);
}

async function cmdBench() {
  console.log('\x1b[1m=== BJP (Boundless JIT Programming) vs Python Benchmark ===\x1b[0m');
  console.log('Workload 1: Recursive Fibonacci fib(38)');
  console.log('Workload 2: Sieve of Eratosthenes up to 2,000,000\n');

  const bjpBenchCode = `
fn fib(n: int) -> int:
    if n <= 1:
        return n
    return fib(n - 1) + fib(n - 2)

fn sieve(limit: int) -> int:
    let flags = alloc_int(limit + 1)
    let mut i = 2
    while i * i <= limit:
        if flags[i] == 0:
            let mut j = i * i
            while j <= limit:
                flags[j] = 1
                j += i
        i += 1
    let mut count = 0
    for k in 2..=limit:
        if flags[k] == 0:
            count += 1
    return count

fn main():
    let t0 = clock_ms()
    let f = fib(38)
    let t1 = clock_ms()
    let p = sieve(2_000_000)
    let t2 = clock_ms()
    print("fib(38) =", f, "| time_ms =", t1 - t0)
    print("primes <= 2,000,000 =", p, "| time_ms =", t2 - t1)
`;

  const pyBenchCode = `
import time

def fib(n):
    if n <= 1:
        return n
    return fib(n - 1) + fib(n - 2)

def sieve(limit):
    flags = [0] * (limit + 1)
    i = 2
    while i * i <= limit:
        if flags[i] == 0:
            j = i * i
            while j <= limit:
                flags[j] = 1
                j += i
        i += 1
    count = 0
    for k in range(2, limit + 1):
        if flags[k] == 0:
            count += 1
    return count

t0 = time.perf_counter()
f = fib(38)
t1 = time.perf_counter()
p = sieve(2_000_000)
t2 = time.perf_counter()
print(f"fib(38) = {f} | time_ms = {(t1 - t0) * 1000:.2f}")
print(f"primes <= 2,000,000 = {p} | time_ms = {(t2 - t1) * 1000:.2f}")
`;

  console.log('\x1b[36m[1/3] Running BJP (.wasm JIT)...\x1b[0m');
  const { wasm, compileMs } = compile(bjpBenchCode, '<bench>');
  const { outputLines: bjpOut } = await runWasm(wasm, { onOutput: (line) => console.log('  ' + line) });
  console.log(`  (compile time: ${compileMs.toFixed(2)}ms, binary size: ${wasm.length} bytes)\n`);

  console.log('\x1b[32m[2/3] Running BJP --native (C++20 -O3)...\x1b[0m');
  try {
    const nat = runNative(bjpBenchCode, '<bench>', { capture: true });
    nat.stdout.trim().split(/\r?\n/).forEach((l) => console.log('  ' + l));
    console.log(`  (native compile: ${nat.compileMs.toFixed(2)}ms, binary size: ${nat.bytes} bytes)\n`);
  } catch (err) {
    console.log('  Native backend unavailable:', err.message, '\n');
  }

  console.log('\x1b[33m[3/3] Running Python 3...\x1b[0m');
  try {
    let pyOut;
    try {
      pyOut = execFileSync('python', ['-c', pyBenchCode], { encoding: 'utf8' });
    } catch {
      pyOut = execFileSync('python3', ['-c', pyBenchCode], { encoding: 'utf8' });
    }
    pyOut
      .trim()
      .split(/\r?\n/)
      .forEach((l) => console.log('  ' + l));

    const extractMs = (lines, idx) => {
      const m = lines[idx]?.match(/time_ms\s*=\s*([\d.]+)/);
      return m ? parseFloat(m[1]) : null;
    };
    const pyLines = pyOut.trim().split(/\r?\n/);
    const bjpFibMs = extractMs(bjpOut, 0);
    const pyFibMs = extractMs(pyLines, 0);
    const bjpSieveMs = extractMs(bjpOut, 1);
    const pySieveMs = extractMs(pyLines, 1);

    console.log('\n\x1b[1mSpeedup Summary:\x1b[0m');
    if (bjpFibMs && pyFibMs) {
      console.log(`  fib(38):          BJP is ${(pyFibMs / bjpFibMs).toFixed(1)}x faster than Python`);
    }
    if (bjpSieveMs && pySieveMs) {
      console.log(`  sieve(2,000,000): BJP is ${(pySieveMs / bjpSieveMs).toFixed(1)}x faster than Python`);
    }
  } catch (err) {
    console.log('  Python not available or failed:', err.message);
  }
}

async function main() {
  const args = process.argv.slice(2);
  const cmd = args[0];

  if (!cmd || cmd === 'help' || cmd === '--help' || cmd === '-h') {
    printHelp();
    return;
  }
  if (cmd === 'version' || cmd === '--version' || cmd === '-v') {
    console.log(`BJP v${VERSION} (Boundless JIT Programming)`);
    return;
  }

  try {
    if (cmd === 'run') {
      if (!args[1]) throw new Error('Missing file path: bjp run <file.bjp>');
      await cmdRun(args[1], args.slice(2));
    } else if (cmd === 'build') {
      if (!args[1]) throw new Error('Missing file path: bjp build <file.bjp>');
      cmdBuild(args[1], args.slice(2));
    } else if (cmd === 'check') {
      if (!args[1]) throw new Error('Missing file path: bjp check <file.bjp>');
      cmdCheck(args[1]);
    } else if (cmd === 'repl') {
      await startRepl();
    } else if (cmd === 'learn') {
      await startLearn();
    } else if (cmd === 'bench') {
      await cmdBench();
    } else {
      console.error(`\x1b[31merror\x1b[0m: Unknown command '${cmd}'`);
      printHelp();
      process.exit(1);
    }
  } catch (err) {
    if (err instanceof BJPError) {
      console.error(err.format());
    } else {
      console.error(`\x1b[31merror\x1b[0m: ${err.message}`);
    }
    process.exit(1);
  }
}

main();
