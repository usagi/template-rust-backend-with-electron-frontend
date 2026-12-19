let project_name = variable::get("project-name");
let crate_name = variable::get("crate_name");

if project_name != "rust-electron-app" {
	file::write("crates/backend/Cargo.toml", [
		"[package]",
		`name = "${project_name}-backend"`,
		"version.workspace = true",
		"edition.workspace = true",
		"rust-version.workspace = true",
		"license.workspace = true",
		"authors.workspace = true",
		"publish = false",
		"description = \"Pure-Rust domain and business-logic layer (zero Node/Electron dependencies)\"",
		"",
		"[dependencies]"
	]);

	file::write("crates/backend/examples/standalone_cli.rs", [
		"//! Standalone CLI example demonstrating that `crates/backend` runs without Electron.",
		"",
		"#![forbid(unsafe_code)]",
		"",
		`use ${crate_name}_backend as backend;`,
		"",
		"fn main() {",
		"\tlet info = backend::backend_info();",
		"\tprintln!(\"{} ({}/{})\", info.backend_version, info.os, info.arch);",
		"\tprintln!(\"sum = {}, utf8 = {}\", backend::example_add(-1.25, 4.5), backend::example_concat(\"🍣su\", \"shi🍣\"));",
		"\tlet report = backend::heavy_compute(120);",
		"\tprintln!(\"F({}) = {} ({:.1} us)\", report.input_n, report.fib_decimal, report.elapsed_micros);",
		"}"
	]);

	file::write("crates/napi-bridge/Cargo.toml", [
		"[package]",
		`name = "${project_name}-napi"`,
		"version.workspace = true",
		"edition.workspace = true",
		"rust-version.workspace = true",
		"license.workspace = true",
		"authors.workspace = true",
		"publish = false",
		"description = \"Thin Node-API (napi-rs v3) marshalling layer exposing the Rust backend to Electron\"",
		"",
		"[lib]",
		"crate-type = [\"cdylib\"]",
		"",
		"[build-dependencies]",
		"napi-build = \"2\"",
		"",
		"[dependencies]",
		"napi = { version = \"3\", default-features = false, features = [\"napi8\"] }",
		"napi-derive = \"3\"",
		`rust-electron-app-backend = { package = "${project_name}-backend", path = "../backend" }`
	]);
}
