# Contributing to BJP

Thank you for your interest in contributing to **BJP (Boundless JIT Programming)**!
BJP is MIT-licensed and open to bug fixes, documentation improvements, new examples, standard library additions, and compiler enhancements.

## Development Setup

1. **Prerequisites**
   - [Node.js](https://nodejs.org/) 18 or newer
   - *(Optional, for `--native` C++20 builds)* `g++` or `clang++` on `PATH` (or set `BJP_CXX`)
2. **Clone and link locally**
   ```bash
   git clone https://github.com/debrajmitramitra-wq/bjp-lang.git
   cd bjp-lang
   npm link   # optional, exposes `bjp` globally
   ```
3. **Run the test suite**
   ```bash
   npm test
   ```
   > If no C++ compiler is installed, the native execution step is skipped while C++20 code generation is still verified.

## Repository Structure

- `bin/bjp.js` — CLI entrypoint (`run`, `build`, `check`, `repl`, `learn`, `bench`, `version`, `help`)
- `src/lexer.js` — Indentation-aware tokenizer
- `src/parser.js` — Recursive-descent AST parser
- `src/loader.js` — Multi-file `.bjp` module resolver and stdlib registry
- `src/checker.js` — Static type, inference, and immutability safety checker
- `src/codegen.js` — Raw WebAssembly (`.wasm`) binary emitter
- `src/runtime.js` — Node.js Wasm host runtime (I/O, strings, dicts, fs, JSON, HTTP, web UI)
- `src/native_codegen.js` — C++20 code generator (`--native`)
- `src/native_runner.js` — C++ compiler discovery and native execution wrapper
- `src/web_ui.js` — Built-in `web` HTML/CSS component helpers
- `src/repl.js` — Stateful interactive REPL
- `src/learn.js` — 5-step interactive tutorial
- `src/errors.js` — Caret-formatted compiler error diagnostics
- `tests/run_tests.js` — End-to-end test suite
- `examples/` — Runnable `.bjp` example programs
- `benchmarks/` — Benchmarks comparing BJP, Python, C++, and Rust

## Making Changes

1. Keep the compiler **zero-dependency** (Node.js built-ins only).
2. Keep both backends in sync when adding core language features or built-ins (`src/codegen.js` + `src/runtime.js` and `src/native_codegen.js`).
3. Add tests in `tests/run_tests.js` for new syntax, diagnostics, or bug fixes.
4. Keep version numbers aligned with `package.json`.
5. Run `npm test` and confirm all tests pass before opening a pull request.

## Reporting Bugs & Ideas

Open an issue on GitHub with:
- A minimal `.bjp` snippet that reproduces the problem
- The command you ran (including whether `--native` was used)
- Expected vs. actual output (plus Node.js version and OS)
