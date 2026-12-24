import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { loadProgram } from './loader.js';
import { check } from './checker.js';
import { generateNativeCpp } from './native_codegen.js';

export function findCppCompiler() {
  const candidates = [
    process.env.BJP_CXX,
    'g++',
    'clang++',
    ...(process.platform === 'win32'
      ? [path.join(os.homedir(), 'w64devkit', 'bin', 'g++.exe')]
      : []),
  ].filter(Boolean);
  for (const cmd of candidates) {
    try {
      execFileSync(cmd, ['--version'], { stdio: 'ignore' });
      return cmd;
    } catch {
      // try next
    }
  }
  throw new Error(
    'C++ compiler (g++ / clang++) not found on PATH for --native compilation. Install g++ or clang++, or set BJP_CXX.'
  );
}

/**
 * Compiles BJP source directly to a native binary via C++20 + g++ -O3 -march=native.
 */
export function buildNative(source, file = '<input>', outExe = null) {
  const t0 = performance.now();
  const ast = loadProgram(source, file);
  const checked = check(ast, file, source);
  const cppSource = generateNativeCpp(checked);

  const compiler = findCppCompiler();
  const exeExt = process.platform === 'win32' ? '.exe' : '';
  const tmpCpp = path.join(os.tmpdir(), `bjp_native_${process.pid}_${Date.now()}.cpp`);
  const targetExe = outExe
    ? path.resolve(outExe)
    : path.join(os.tmpdir(), `bjp_native_${process.pid}_${Date.now()}${exeExt}`);

  fs.writeFileSync(tmpCpp, cppSource, 'utf8');
  try {
    execFileSync(compiler, ['-O3', '-march=native', '-std=c++20', tmpCpp, '-o', targetExe], {
      encoding: 'utf8',
    });
  } finally {
    if (fs.existsSync(tmpCpp)) fs.unlinkSync(tmpCpp);
  }
  const compileMs = performance.now() - t0;
  const bytes = fs.statSync(targetExe).size;
  return { exePath: targetExe, compileMs, bytes };
}

export function runNative(source, file = '<input>', { cliArgs = [], stdinText = null, capture = false } = {}) {
  const { exePath, compileMs, bytes } = buildNative(source, file);
  try {
    const t0 = performance.now();
    const res = spawnSync(exePath, cliArgs, {
      encoding: 'utf8',
      input: stdinText ?? undefined,
      stdio: capture ? ['pipe', 'pipe', 'pipe'] : ['inherit', 'inherit', 'inherit'],
    });
    const runMs = performance.now() - t0;
    if (res.status !== 0) {
      throw new Error(res.stderr || `Native binary exited with code ${res.status}`);
    }
    return {
      compileMs,
      runMs,
      bytes,
      stdout: res.stdout ?? '',
    };
  } finally {
    if (fs.existsSync(exePath)) fs.unlinkSync(exePath);
  }
}
