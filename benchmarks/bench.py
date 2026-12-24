import time

def fib(n: int) -> int:
    if n <= 1:
        return n
    return fib(n - 1) + fib(n - 2)

def sieve(limit: int) -> int:
    flags = bytearray(limit + 1)
    i = 2
    while i * i <= limit:
        if flags[i] == 0:
            j = i * i
            while j <= limit:
                flags[j] = 1
                j += i
        i += 1
    return sum(1 for k in range(2, limit + 1) if flags[k] == 0)

t0 = time.perf_counter()
f = fib(38)
t1 = time.perf_counter()
p = sieve(2_000_000)
t2 = time.perf_counter()
print(f"Python | fib(38)={f} ({(t1 - t0) * 1000:.2f} ms) | primes={p} ({(t2 - t1) * 1000:.2f} ms)")
