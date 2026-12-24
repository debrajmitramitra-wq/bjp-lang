use std::hint::black_box;
use std::time::Instant;

fn fib(n: i64) -> i64 {
    if n <= 1 {
        return n;
    }
    fib(n - 1) + fib(n - 2)
}

fn sieve(limit: usize) -> usize {
    let mut flags = vec![0u8; limit + 1];
    let mut i = 2;
    while i * i <= limit {
        if flags[i] == 0 {
            let mut j = i * i;
            while j <= limit {
                flags[j] = 1;
                j += i;
            }
        }
        i += 1;
    }
    flags[2..=limit].iter().filter(|&&v| v == 0).count()
}

fn main() {
    let t0 = Instant::now();
    let f = black_box(fib(black_box(38)));
    let fib_ms = t0.elapsed().as_secs_f64() * 1000.0;

    let t1 = Instant::now();
    let p = black_box(sieve(black_box(2_000_000)));
    let sieve_ms = t1.elapsed().as_secs_f64() * 1000.0;

    println!(
        "Rust   | fib(38)={} ({:.2} ms) | primes={} ({:.2} ms)",
        f, fib_ms, p, sieve_ms
    );
}
