//! Pure safe Rust domain & business-logic crate.
//!
//! Keep all core algorithms, data models, and domain validation here:
//! - `#![forbid(unsafe_code)]` guarantees memory safety across all business logic.
//! - Zero Node.js or Electron dependencies, so `cargo test` runs natively in milliseconds
//!   and the crate can be reused across CLI, server, or WebAssembly targets.

#![forbid(unsafe_code)]

use std::{env, process, time::Instant};

/// Runtime metadata describing the native Rust backend process.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BackendInfo {
	/// Crate name and version.
	pub backend_version: String,
	/// Target operating system (`"windows"`, `"macos"`, `"linux"`, etc.).
	pub os: &'static str,
	/// Target CPU architecture (`"x86_64"`, `"aarch64"`, etc.).
	pub arch: &'static str,
	/// OS process ID hosting the native addon (Electron Main process).
	pub pid: u32,
}

/// Summary statistics computed over a raw byte buffer without copying into JSON arrays.
#[derive(Debug, Clone, PartialEq)]
pub struct BufferStats {
	/// Number of bytes inspected.
	pub byte_len: u32,
	/// 64-bit FNV-1a digest formatted as 16 lowercase hex digits.
	pub fnv1a_hex: String,
	/// Minimum byte value (`0` if empty).
	pub min_byte: u8,
	/// Maximum byte value (`0` if empty).
	pub max_byte: u8,
	/// Arithmetic mean of all bytes (`0.0` if empty).
	pub mean_byte: f64,
}

/// Result of a CPU-bound computation executed off the Electron UI thread.
#[derive(Debug, Clone, PartialEq)]
pub struct ComputeReport {
	/// Requested sequence index `n`.
	pub input_n: u32,
	/// Saturating `u64` Fibonacci value `F(n)` formatted as decimal string (exact past `Number.MAX_SAFE_INTEGER`).
	pub fib_decimal: String,
	/// Count of prime numbers `<= n * 250` (simulated CPU workload).
	pub primes_found: u32,
	/// Native execution time in microseconds.
	pub elapsed_micros: f64,
}

/// Returns static & process metadata from the native Rust backend.
#[must_use]
pub fn backend_info() -> BackendInfo {
	BackendInfo {
		backend_version: format!("{} {}", env!("CARGO_PKG_NAME"), env!("CARGO_PKG_VERSION")),
		os: env::consts::OS,
		arch: env::consts::ARCH,
		pid: process::id(),
	}
}

/// Adds two `f64` numbers in native Rust.
#[must_use]
pub const fn example_add(a: f64, b: f64) -> f64 {
	a + b
}

/// Concatenates two UTF-8 strings (including multi-byte emoji such as `🍣` and `🌶`).
#[must_use]
pub fn example_concat(a: &str, b: &str) -> String {
	let mut out = String::with_capacity(a.len() + b.len());
	out.push_str(a);
	out.push_str(b);
	out
}

/// Analyzes a raw `&[u8]` slice (received zero-copy from a JS `Uint8Array`) and computes FNV-1a + summary stats.
#[must_use]
#[allow(clippy::cast_possible_truncation, clippy::cast_precision_loss)]
pub fn analyze_bytes(bytes: &[u8]) -> BufferStats {
	const FNV_OFFSET: u64 = 0xcbf2_9ce4_8422_2325;
	const FNV_PRIME: u64 = 0x0100_0000_01b3;

	let mut hash = FNV_OFFSET;
	let mut min_b = u8::MAX;
	let mut max_b = 0_u8;
	let mut sum = 0_u64;

	for &b in bytes {
		hash ^= u64::from(b);
		hash = hash.wrapping_mul(FNV_PRIME);
		min_b = min_b.min(b);
		max_b = max_b.max(b);
		sum += u64::from(b);
	}

	if bytes.is_empty() {
		BufferStats {
			byte_len: 0,
			fnv1a_hex: format!("{hash:016x}"),
			min_byte: 0,
			max_byte: 0,
			mean_byte: 0.0,
		}
	} else {
		BufferStats {
			byte_len: bytes.len() as u32,
			fnv1a_hex: format!("{hash:016x}"),
			min_byte: min_b,
			max_byte: max_b,
			mean_byte: (sum as f64) / (bytes.len() as f64),
		}
	}
}

/// Applies a reversible bytewise XOR mask to a payload, returning a freshly allocated `Vec<u8>`.
#[must_use]
pub fn xor_transform(bytes: &[u8], key: u8) -> Vec<u8> {
	bytes.iter().map(|&b| b ^ key).collect()
}

/// Runs a CPU-bound calculation suitable for offloading onto libuv's worker pool via N-API `AsyncTask`.
#[must_use]
#[allow(clippy::cast_precision_loss)]
pub fn heavy_compute(n: u32) -> ComputeReport {
	let started = Instant::now();
	let clamped = n.min(180);

	// 128-bit exact Fibonacci up to F(180) (well beyond IEEE-754 f64 53-bit precision!)
	let (mut a, mut b) = (0_u128, 1_u128);
	for _ in 0..clamped {
		let next = a.saturating_add(b);
		a = b;
		b = next;
	}

	// Sieve primes up to `clamped * 250` as a deterministic CPU benchmark
	let limit = (clamped as usize).saturating_mul(250);
	let primes_found = count_primes_up_to(limit);
	let elapsed_micros = started.elapsed().as_secs_f64() * 1_000_000.0;

	ComputeReport {
		input_n: clamped,
		fib_decimal: a.to_string(),
		primes_found,
		elapsed_micros,
	}
}

#[allow(clippy::cast_possible_truncation)]
fn count_primes_up_to(limit: usize) -> u32 {
	if limit < 2 {
		return 0;
	}
	let mut is_prime = vec![true; limit + 1];
	is_prime[0] = false;
	is_prime[1] = false;
	let mut p = 2;
	while p * p <= limit {
		if is_prime[p] {
			let mut multiple = p * p;
			while multiple <= limit {
				is_prime[multiple] = false;
				multiple += p;
			}
		}
		p += 1;
	}
	is_prime.into_iter().filter(|&flag| flag).count() as u32
}

#[cfg(test)]
mod tests {
	use super::*;

	#[test]
	fn add_and_utf8_emoji_concat() {
		assert!((example_add(-1.25, 4.5) - 3.25).abs() < f64::EPSILON);
		assert_eq!(example_concat("🍣su", "shi🍣"), "🍣sushi🍣");
		assert_eq!(example_concat("🌶haba", "nero🌶"), "🌶habanero🌶");
	}

	#[test]
	fn binary_analysis_and_xor_round_trip() {
		let payload = b"USAGI.NETWORK Rust + Electron";
		let stats = analyze_bytes(payload);
		assert_eq!(stats.byte_len, 29);
		assert_eq!(stats.fnv1a_hex.len(), 16);
		assert!(stats.min_byte <= stats.max_byte);

		let masked = xor_transform(payload, 0xA5);
		assert_ne!(masked.as_slice(), payload);
		let restored = xor_transform(&masked, 0xA5);
		assert_eq!(restored.as_slice(), payload);
	}

	#[test]
	fn heavy_compute_fibonacci_100_is_exact_u128() {
		let report = heavy_compute(100);
		assert_eq!(report.input_n, 100);
		assert_eq!(report.fib_decimal, "354224848179261915075");
		assert!(report.primes_found > 2_000);
	}
}
