//! Thin Node-API (`napi-rs` v3) marshalling bridge.
//!
//! Translates between JavaScript/TypeScript values (including zero-copy `Uint8Array` views
//! and libuv worker-pool `AsyncTask`s) and the pure-Rust `rust_electron_app_backend` crate,
//! automatically generating `native/index.d.ts` TypeScript definitions.

use napi::{
	Env, Result, Task,
	bindgen_prelude::{AsyncTask, Uint8Array},
};
use napi_derive::napi;
use rust_electron_app_backend as backend;

/// Native Rust runtime metadata exposed to TypeScript.
#[napi(object)]
pub struct JsBackendInfo {
	pub backend_version: String,
	pub os: String,
	pub arch: String,
	pub pid: u32,
}

/// Zero-copy binary buffer summary exposed to TypeScript.
#[napi(object)]
pub struct JsBufferStats {
	pub byte_len: u32,
	#[napi(js_name = "fnv1aHex")]
	pub fnv1a_hex: String,
	pub min_byte: u8,
	pub max_byte: u8,
	pub mean_byte: f64,
}

/// Result of an off-thread Rust `AsyncTask` computation.
#[napi(object)]
pub struct JsComputeReport {
	pub input_n: u32,
	pub fib_decimal: String,
	pub primes_found: u32,
	pub elapsed_micros: f64,
}

impl From<backend::ComputeReport> for JsComputeReport {
	fn from(r: backend::ComputeReport) -> Self {
		Self {
			input_n: r.input_n,
			fib_decimal: r.fib_decimal,
			primes_found: r.primes_found,
			elapsed_micros: r.elapsed_micros,
		}
	}
}

/// Background worker task running `backend::heavy_compute` on libuv's thread pool
/// without blocking Electron's Main or Renderer threads.
pub struct HeavyComputeTask {
	n: u32,
}

#[napi]
impl Task for HeavyComputeTask {
	type Output = backend::ComputeReport;
	type JsValue = JsComputeReport;

	fn compute(&mut self) -> Result<Self::Output> {
		Ok(backend::heavy_compute(self.n))
	}

	fn resolve(&mut self, _env: Env, output: Self::Output) -> Result<Self::JsValue> {
		Ok(JsComputeReport::from(output))
	}
}

/// Returns native Rust backend process & target metadata.
#[napi]
#[must_use]
pub fn get_backend_info() -> JsBackendInfo {
	let info = backend::backend_info();
	JsBackendInfo {
		backend_version: info.backend_version,
		os: info.os.to_owned(),
		arch: info.arch.to_owned(),
		pid: info.pid,
	}
}

/// Synchronous scalar `f64` addition in Rust.
#[napi]
#[must_use]
pub fn example_add(a: f64, b: f64) -> f64 {
	backend::example_add(a, b)
}

/// Synchronous UTF-8 string concatenation in Rust.
#[napi]
#[allow(clippy::needless_pass_by_value)]
#[must_use]
pub fn example_concat(a: String, b: String) -> String {
	backend::example_concat(&a, &b)
}

/// Zero-copy `Uint8Array` inspection: reads the JS `Uint8Array` backing store directly as `&[u8]`.
#[napi]
#[allow(clippy::needless_pass_by_value)]
#[must_use]
pub fn analyze_bytes(payload: Uint8Array) -> JsBufferStats {
	let s = backend::analyze_bytes(&payload);
	JsBufferStats {
		byte_len: s.byte_len,
		fnv1a_hex: s.fnv1a_hex,
		min_byte: s.min_byte,
		max_byte: s.max_byte,
		mean_byte: s.mean_byte,
	}
}

/// Binary `Uint8Array` -> Rust `Vec<u8>` -> `Uint8Array` XOR transformation.
#[napi]
#[allow(clippy::needless_pass_by_value)]
#[must_use]
pub fn xor_transform(payload: Uint8Array, key: u8) -> Uint8Array {
	Uint8Array::from(backend::xor_transform(&payload, key))
}

/// Asynchronous off-thread computation returning a native `Promise<JsComputeReport>` to JS/TS.
#[napi]
#[must_use]
pub fn heavy_compute_async(n: u32) -> AsyncTask<HeavyComputeTask> {
	AsyncTask::new(HeavyComputeTask { n })
}
