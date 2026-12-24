#include <chrono>
#include <cstdint>
#include <iomanip>
#include <iostream>
#include <vector>

int64_t fib(int64_t n) {
    if (n <= 1) return n;
    return fib(n - 1) + fib(n - 2);
}

int64_t sieve(int64_t limit) {
    std::vector<uint8_t> flags(limit + 1, 0);
    for (int64_t i = 2; i * i <= limit; ++i) {
        if (flags[i] == 0) {
            for (int64_t j = i * i; j <= limit; j += i) {
                flags[j] = 1;
            }
        }
    }
    int64_t count = 0;
    for (int64_t k = 2; k <= limit; ++k) {
        if (flags[k] == 0) ++count;
    }
    return count;
}

int main() {
    using clock = std::chrono::high_resolution_clock;
    auto t0 = clock::now();
    volatile int64_t f = fib(38);
    auto t1 = clock::now();
    volatile int64_t p = sieve(2000000);
    auto t2 = clock::now();

    double fib_ms = std::chrono::duration<double, std::milli>(t1 - t0).count();
    double sieve_ms = std::chrono::duration<double, std::milli>(t2 - t1).count();
    std::cout << std::fixed << std::setprecision(2)
              << "C++    | fib(38)=" << f << " (" << fib_ms << " ms) | primes=" << p << " (" << sieve_ms << " ms)\n";
    return 0;
}
