# BJP — Boundless JIT Programming

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Zero Dependencies](https://img.shields.io/badge/dependencies-0-brightgreen.svg)](#architecture)
[![Backends: Wasm & C++20](https://img.shields.io/badge/backends-Wasm%20%7C%20C%2B%2B20-orange.svg)](#dual-compilation-backends)
[![Node.js >= 18](https://img.shields.io/badge/node-%3E%3D18-339933.svg)](#installation)

**BJP** (`.bjp`) is an open-source, zero-dependency programming language designed to combine:

- **Python-style readability** — indentation blocks, f-strings, zero boilerplate scripts (no `fn main()` required)
- **Rust-style safety** — static type checking, immutability by default (`let` vs `let mut`), bounds-checked arrays, and caret-formatted compiler diagnostics
- **Fast compilation & execution** — compiles directly to raw **WebAssembly (`.wasm`)** bytecode out of the box, or optionally to an optimized **native C++20 binary (`--native`)** via `g++`/`clang++ -O3`

> **Current version:** `v0.5.0` · **License:** [MIT](./LICENSE) (free to use, modify, share, and build upon)

---

## Table of Contents

- [Why BJP?](#why-bjp)
- [Installation](#installation)
- [Quick Start](#quick-start)
- [CLI Reference](#cli-reference)
- [Language Tour](#language-tour)
- [Standard Library & Built-ins](#standard-library--built-ins)
- [Dual Compilation Backends](#dual-compilation-backends)
- [Benchmarks](#benchmarks)
- [Examples](#examples)
- [Architecture](#architecture)
- [Known Limitations & Roadmap](#known-limitations--roadmap)
- [Testing & Contributing](#testing--contributing)
- [License](#license)

---

## Why BJP?

- **Zero npm dependencies** — lexer, parser, module loader, type checker, raw `.wasm` emitter, C++20 backend, runtime, REPL, and tutorial are all pure Node.js ES modules.
- **Tiny binaries, instant compiles** — `examples/primes.bjp` compiles to ~2.6 KB of raw `.wasm` in under 10 ms.
- **Beginner friendly** — interactive `bjp learn` 5-step tutorial, stateful `bjp repl`, smart `[]` / `{}` inference, mixed `int` + `float` promotion, and helpful error hints (e.g., reminding you to use `fn` instead of Python's `def`).
- **Batteries included** — built-in `math`, `fs`, `json`, `http` (client & server), `sys`, and `web` (HTML/CSS page builder) modules.

---

## Installation

### Prerequisites

- **[Node.js](https://nodejs.org/) >= 18** (required for the compiler CLI and `.wasm` runtime)
- **Optional — for `--native` C++20 compilation:** `g++` or `clang++` on your `PATH` (or set the `BJP_CXX` environment variable to your compiler path)

### Setup

```bash
git clone https://github.com/debrajmitramitra-wq/bjp-lang.git
cd bjp-lang

# Option 1: Run directly via Node
node bin/bjp.js version

# Option 2: Install the `bjp` CLI globally from this checkout
npm link
bjp version
```

---

## Quick Start

Create `hello.bjp`:

```python
let name = "World"
let year = 2026

print(f"Hello, {name}! Welcome to BJP ({year}).")

for i in 1..=3:
    print(f"Step {i}")
```

Run it as WebAssembly (default) or as a native C++20 binary:

```bash
bjp run hello.bjp             # Compiles to raw .wasm and executes via Node's Wasm JIT
bjp run hello.bjp --native    # Compiles via C++20 (-O3 -march=native) and executes
bjp check hello.bjp           # Type-check & safety-check without running
bjp build hello.bjp           # Outputs hello.wasm
bjp build hello.bjp --native  # Outputs hello.exe (Windows) or hello (Linux/macOS)
```

Or jump straight into the interactive shell or guided tutorial:

```bash
bjp repl    # Stateful interactive REPL
bjp learn   # 5-step hands-on beginner tutorial
```

---

## CLI Reference

| Command | Description |
| :--- | :--- |
| `bjp run <file.bjp> [--native] [args...]` | Compile and run a BJP program (`.wasm` default, or C++20 `--native`) |
| `bjp build <file.bjp> [--native] [out]` | Emit a standalone `.wasm` module or native executable |
| `bjp check <file.bjp>` | Run lexing, parsing, imports, type checking, and safety checks only |
| `bjp repl` | Launch the interactive REPL (preserves `fn`, `struct`, and variables) |
| `bjp learn` | Launch the 5-step interactive tutorial (`.hint`, `.skip`, `.quit`) |
| `bjp bench` | Run live CPU benchmarks: BJP (`.wasm` & `--native`) vs Python 3 |
| `bjp version` | Print the BJP version |
| `bjp help` | Show CLI usage |

---

## Language Tour

### 1. Variables & Immutability

Variables are immutable by default. Add `mut` when a variable needs to change.

```python
let x = 10          # immutable int (64-bit)
# x = 20            # Compile error[Safety]: immutable variable 'x'

let mut count = 0   # mutable int
count += 5
```

### 2. Types & Smart Inference

| Type | Description | Example |
| :--- | :--- | :--- |
| `int` | 64-bit signed integer | `42`, `5_000_000_000` |
| `float` | 64-bit floating point | `3.14`, `10 + 2.5` (auto-promoted) |
| `bool` | Boolean | `true`, `false` |
| `str` | String (supports `f"..."` interpolation) | `"hello"`, `f"val={x}"` |
| `T[]` | Dynamic array (bounds-checked) | `[1, 2, 3]`, `let mut xs: str[] = []` |
| `dict<K, V>` | Dictionary / hash map | `{"a": 1, "b": 2}`, `dict<int, str>()` |
| `struct` | Custom record with fields & methods | `Vector2(x: 3.0, y: 4.0)` |
| `void` | No return value | default for functions without `->` |

Empty lists (`[]`) and dictionaries (`{}`) infer their element/key/value types from first use:

```python
let mut langs = []
langs.push("Python")
langs.push("Rust")
langs.push("BJP")

let mut scores = {}
scores["BJP"] = 100
```

### 3. Strings & f-Strings

```python
let user = "Debraj"
let score = 95
print(f"Player {user} scored {score + 5}!")
print("Score: " + score + " | Pass: " + true)

let clean = "  hello bjp  ".trim().upper()
let parts = clean.split(" ")
print(clean.contains("BJP"), parts[0])
```

### 4. Control Flow

```python
let mut sum = 0
for i in 1..=10:          # inclusive range (use `..` for exclusive)
    if i % 2 == 0:
        continue
    if i > 7:
        break
    sum += i

let mut n = 3
while n > 0:
    print(n)
    n -= 1

for item in ["a", "b", "c"]:
    print(item)
```

Operators: `+`, `-`, `*`, `/`, `%`, `+=`, `-=`, `*=`, `/=`, `==`, `!=`, `<`, `<=`, `>`, `>=`, `and`, `or`, `not`.

### 5. Functions & Structs

Functions work both at top level alongside scripts and with an explicit `fn main():`. Struct fields are immutable unless marked `mut`, and constructors support both positional and named arguments.

```python
struct User:
    name: str
    mut age: int

    fn birthday(self) -> int:
        self.age += 1
        return self.age

    fn summary(self) -> str:
        return f"{self.name} ({self.age})"

let mut u = User(name: "Ada", age: 30)
u.birthday()
print(u.summary())
```

### 6. Multi-File Imports

Import local `.bjp` modules (relative paths, with circular-import detection) or standard library modules:

```python
import "utils.bjp"
import math
import json
```

When importing another `.bjp` file, its `main()` function is skipped so modules can keep standalone self-tests.

### 7. Compiler Diagnostics

Compile-time errors include phase (`Lexer`, `Parser`, `Module`, `Type`, `Safety`), file location, and a source caret:

```text
error[Safety]: Cannot assign to immutable variable 'x'.
  --> example.bjp:2:1
  |
2 | x = 6
  | ^
```

---

## Standard Library & Built-ins

### Core Built-ins

- **I/O & System:** `print(...)`, `input(prompt?)`, `args() -> str[]`, `clock_ms() -> float`, `sleep_ms(ms)`
- **Conversions:** `int(x)`, `float(x)`, `str(x)`, `bool(x)`, `parse_int(s)`, `parse_float(s)`
- **Collections & Allocation:** `len(x)`, `push(arr, val)`, `pop(arr)`, `alloc_int(n)`, `alloc_float(n)`, `alloc_bool(n)`, `alloc_str(n)`
- **Math (global aliases):** `sqrt`, `sin`, `cos`, `pow`, `floor`, `ceil`, `round`, `abs`, `min`, `max`, `rand_int(lo, hi)`, `rand_float()`
- **Strings (functions & methods):** `s.len()`, `s.upper()`, `s.lower()`, `s.trim()`, `s.contains(sub)`, `s.starts_with(pre)`, `s.ends_with(suf)`, `s.split(sep)`, `s.substr(start, len)`, `s.replace(a, b)`
- **Array methods:** `arr.push(val)`, `arr.pop()`, `arr.len()`
- **Dict methods:** `d.has(k)`, `d.get(k, default)`, `d.delete(k)`, `d.keys()`, `d.len()`
- **File I/O (global aliases):** `read_file(p)`, `write_file(p, s)`, `append_file(p, s)`, `file_exists(p)`

### Standard Modules (`import <module>`)

| Module | Functions |
| :--- | :--- |
| `math` | `sqrt`, `sin`, `cos`, `pow`, `floor`, `ceil`, `round`, `abs`, `min`, `max`, `rand_int`, `rand_float` |
| `fs` | `read(path)`, `write(path, text)`, `append(path, text)`, `exists(path)` |
| `json` | `parse(str)`, `stringify(dict)`, `get(json_str, dot_path)` |
| `http` | `get(url)`, `post(url, body)`, `serve(port, handler_fn_name)`, `file(path)` |
| `sys` | `args()`, `sleep(ms)`, `clock()`, `input(prompt?)` |
| `web` | `page`, `navbar`, `hero`, `specs`, `section`, `cards`, `compare`, `code`, `playground`, `benchmarks`, `footer`, `html` |

---

## Dual Compilation Backends

| Feature | WebAssembly (default) | Native C++20 (`--native`) |
| :--- | :--- | :--- |
| Output | `.wasm` binary (tiny, instant compile) | Native executable (`.exe` on Windows, binary on Unix) |
| External compiler needed | None (pure Node.js) | `g++` or `clang++` (or `BJP_CXX`) |
| Core syntax, structs, lists, dicts, f-strings | Yes | Yes |
| `math`, `fs`, `sys`, string methods | Yes | Yes |
| `json`, `http`, `web` | Yes | Not yet (throws a helpful error) |
| Bounds checks | Wasm trap (`unreachable`) | Runtime error & abort |
| Memory model | Arena bump allocator | C++ RAII (`std::shared_ptr`) |

---

## Benchmarks

Workloads: recursive `fib(38)` and Sieve of Eratosthenes up to `2,000,000` (see [`benchmarks/`](./benchmarks)).

Measured on Windows with **Node.js v24.17.0**, **Python 3.14.6**, and **Rust 1.100.1 (`opt-level=3`)**:

| Runtime | `fib(38)` | `sieve(2,000,000)` | Notes |
| :--- | ---: | ---: | :--- |
| **BJP (`.wasm`)** | **162.2 ms** | **36.4 ms** | Compiled to 2,659 bytes `.wasm` in 9.07 ms |
| Python 3.14.6 | 6,308.0 ms | 315.4 ms | **BJP is ~38.9x faster on `fib`, ~8.7x faster on `sieve`** |
| Rust 1.100.1 (`-O3`) | 93.3 ms | 4.4 ms | Ahead-of-time native baseline |

> `g++`/`clang++` was not installed on the machine used for this table, so BJP `--native` and C++ rows are omitted rather than estimated. Run the full suite locally:
>
> ```bash
> npm run bench                        # Live BJP (.wasm & --native) vs Python
> pwsh ./benchmarks/run_all.ps1        # BJP (.wasm & --native) vs Python vs C++ vs Rust
> ```

---

## Examples

| File | What it demonstrates |
| :--- | :--- |
| [`examples/easy_start.bjp`](./examples/easy_start.bjp) | Top-level script (no `fn main()`), f-strings, mixed math, inferred `[]`/`{}` |
| [`examples/hello.bjp`](./examples/hello.bjp) | Functions, loops, typed arrays, and casting |
| [`examples/primes.bjp`](./examples/primes.bjp) | Fast prime sieve up to 100,000 and `sqrt` math |
| [`examples/allrounder.bjp`](./examples/allrounder.bjp) | Multi-file import (`utils.bjp`), structs, methods, lists, dicts, `math`, `json` |
| [`examples/utils.bjp`](./examples/utils.bjp) | Reusable module defining `Vector2` and `greet_banner` |
| [`examples/server.bjp`](./examples/server.bjp) | Minimal HTTP server using `import http` and `http.serve` |

Run any example with:

```bash
bjp run examples/allrounder.bjp
```

---

## Architecture

```text
  .bjp source (+ relative imports)
          │
          ▼
     src/lexer.js      Indentation-aware tokenizer
          │
          ▼
     src/parser.js     Recursive-descent AST builder
          │
          ▼
     src/loader.js     Multi-file resolver & stdlib registry
          │
          ▼
     src/checker.js    Static typing, inference & mutability checks
          │
     ┌────┴──────────────────────┐
     ▼                           ▼
src/codegen.js          src/native_codegen.js
Raw .wasm bytecode      C++20 source
     │                           │
     ▼                           ▼
src/runtime.js          src/native_runner.js
Node.js Wasm host       g++ / clang++ -O3 -march=native
```

Additional modules:
- `bin/bjp.js` — CLI entrypoint
- `src/errors.js` — Rust-style diagnostic formatter
- `src/repl.js` — Stateful REPL session
- `src/learn.js` — 5-step interactive tutorial
- `src/web_ui.js` — Component helpers backing `import web`

---

## Known Limitations & Roadmap

We keep the trade-offs transparent so you know where BJP excels today and where contributions help most:

- **No garbage collector yet in Wasm mode:** `src/codegen.js` uses a monotonic bump allocator (`memory.grow`). This is great for scripts, CLI tools, and benchmarks, but long-running `http.serve` processes will steadily grow memory per request.
- **Native backend parity:** `--native` currently supports core language features, `math`, `fs`, `sys`, and string methods, but not `http`, `json`, or `web`.
- **Synchronous HTTP client:** `http.get` / `http.post` run via a short-lived Node subprocess (`execFileSync`) to provide synchronous calls from Wasm.
- **File-serving scope:** `http.file(path)` restricts served files to the current working directory (blocking `..` path traversal and escaping symlinks).
- **Unicode string indexing in `--native`:** Native mode currently uses byte length/iteration (`std::string`), whereas Wasm mode iterates Unicode code points (`Array.from`).
- **Planned improvements:** Arena reset/GC for Wasm servers, `json`/`http` support in `--native`, direct `http` worker/async support, and richer editor syntax highlighting.

---

## Testing & Contributing

```bash
npm test
```

The test suite covers arithmetic, immutability safety, static typing, 64-bit recursion, loops, dynamic arrays, strings, structs, dictionaries, file I/O, JSON, math, CLI args, multi-file imports, REPL state, bounds trapping, top-level scripts, f-strings, auto-promotion, parser hints, `web` page generation, and C++20 native code generation (plus full native execution whenever `g++` or `clang++` is available, as in GitHub Actions CI).

Contributions are welcome! Please read [CONTRIBUTING.md](./CONTRIBUTING.md) before opening a pull request.

---

## License

Released under the [MIT License](./LICENSE) © 2026 Debraj Mitra.
You are free to use, copy, modify, publish, distribute, and build commercial or non-commercial projects with BJP.
