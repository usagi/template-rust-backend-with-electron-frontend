//! Standalone CLI example demonstrating that `crates/backend` has zero Node.js
//! or Electron dependencies and can be executed directly as a native Rust binary:
//!
//! ```sh
//! cargo run -p rust-electron-app-backend --example standalone_cli -- 120
//! ```

#![forbid(unsafe_code)]

use std::env;

use rust_electron_app_backend as backend;

fn main() {
	let n = env::args()
		.nth(1)
		.and_then(|arg| arg.parse::<u32>().ok())
		.unwrap_or(120);

	let info = backend::backend_info();
	println!(
		"[1] Backend Info : {} ({}/{}, PID {})",
		info.backend_version, info.os, info.arch, info.pid
	);

	let sum = backend::example_add(-1.25, 4.5);
	let sushi = backend::example_concat("🍣su", "shi🍣");
	let habanero = backend::example_concat("🌶haba", "nero🌶");
	println!("[2] Scalar/UTF-8 : -1.25 + 4.5 = {sum}, {sushi}, {habanero}");

	let payload = b"USAGI.NETWORK - standalone pure-Rust backend";
	let stats = backend::analyze_bytes(payload);
	let masked = backend::xor_transform(payload, 0xa5);
	let restored = backend::xor_transform(&masked, 0xa5);
	println!(
		"[3] Binary Slice : {} B, FNV-1a = 0x{}, XOR round-trip ok = {}",
		stats.byte_len,
		stats.fnv1a_hex,
		restored == payload
	);

	let report = backend::heavy_compute(n);
	println!(
		"[4] Heavy Compute: F({}) = {} ({} primes sieved in {:.1} us)",
		report.input_n, report.fib_decimal, report.primes_found, report.elapsed_micros
	);
}
