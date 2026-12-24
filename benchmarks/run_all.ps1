$ErrorActionPreference = 'Stop'
$dir = Split-Path -Parent $MyInvocation.MyCommand.Path
$bjpBin = Join-Path $dir "..\bin\bjp.js"

Write-Host "=== Speed Benchmark: BJP (.wasm & --native) vs Python vs C++ vs Rust ===" -ForegroundColor Cyan
Write-Host ""

# 1. BJP (.wasm)
node $bjpBin run (Join-Path $dir "bench.bjp")

# 2. BJP (--native binary via GCC/Clang -O3)
node $bjpBin run (Join-Path $dir "bench.bjp") --native

# 3. Python
if (Get-Command python -ErrorAction SilentlyContinue) {
    python (Join-Path $dir "bench.py")
} elseif (Get-Command python3 -ErrorAction SilentlyContinue) {
    python3 (Join-Path $dir "bench.py")
} else {
    Write-Host "Python | NOT INSTALLED" -ForegroundColor Yellow
}

# 4. C++ (g++ or clang++)
$cppExe = Join-Path $env:TEMP "bjp_bench_cpp.exe"
if (Get-Command g++ -ErrorAction SilentlyContinue) {
    g++ -O3 (Join-Path $dir "bench.cpp") -o $cppExe
    & $cppExe
} elseif (Get-Command clang++ -ErrorAction SilentlyContinue) {
    clang++ -O3 (Join-Path $dir "bench.cpp") -o $cppExe
    & $cppExe
} else {
    Write-Host "C++    | NOT INSTALLED (install with: winget install BrechtSanders.WinLibs.POSIX.UCRT)" -ForegroundColor Yellow
}

# 5. Rust (rustc)
$rsExe = Join-Path $env:TEMP "bjp_bench_rs.exe"
if (Get-Command rustc -ErrorAction SilentlyContinue) {
    rustc -C opt-level=3 -C link-self-contained=yes (Join-Path $dir "bench.rs") -o $rsExe
    & $rsExe
} else {
    Write-Host "Rust   | NOT INSTALLED (install with: winget install Rustlang.Rustup)" -ForegroundColor Yellow
}
