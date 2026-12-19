# template-rust-backend-with-electron-frontend

**English** | [日本語](README.ja.md)

[![CI](https://github.com/usagi/template-rust-backend-with-electron-frontend/actions/workflows/ci.yml/badge.svg)](https://github.com/usagi/template-rust-backend-with-electron-frontend/actions/workflows/ci.yml)
[![Rust 1.100.1+](https://img.shields.io/badge/rust-1.100.1%2B-dea584?logo=rust)](https://www.rust-lang.org/)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

A production-ready desktop application template combining a **pure safe Rust (`1.100.1`, Edition 2024) backend** with a **security-hardened Electron + Vite + React 19 + TypeScript frontend**, bridged through ABI-stable **Node-API (`napi-rs` v3)** with automatic end-to-end TypeScript type generation.

![Application Screenshot](docs/screenshot.webp)

---

## Architecture Highlights

```mermaid
flowchart LR
  subgraph Renderer["Electron Renderer (sandbox: true)"]
    UI["React 19 + Vite 8 (src/)"]
  end

  subgraph Preload["Sandboxed Preload"]
    CB["contextBridge (electron/preload.ts)"]
  end

  subgraph Main["Electron Main Process"]
    IPC["Typed ipcMain.handle (electron/main.ts)"]
    Addon["native/*.node (ABI-stable Node-API v8)"]
  end

  subgraph Rust["Rust 1.100.1 Workspace (Edition 2024)"]
    Bridge["crates/napi-bridge (napi-rs v3)"]
    Core["crates/backend (#![forbid(unsafe_code)])"]
  end

  UI <-->|"window.rustBackend"| CB
  CB <-->|"ipcRenderer.invoke"| IPC
  IPC <--> Addon
  Addon <--> Bridge
  Bridge <--> Core
```

1. **Two-Layer Rust Workspace (`Cargo.toml`, `resolver = "3"`)**
   - **`crates/backend`**: Pure safe Rust domain and business-logic crate (`#![forbid(unsafe_code)]`) with **zero** Node.js or Electron dependencies. Runs `cargo test` natively in milliseconds and remains reusable across CLI, server, or WebAssembly targets.
   - **`crates/napi-bridge`**: Ultra-thin `cdylib` marshalling crate powered by **`napi-rs` v3** (`features = ["napi8"]`, no Tokio bloat). Exposes synchronous functions, zero-copy `Uint8Array` views (`&[u8]`), and non-blocking libuv worker-pool `AsyncTask`s, while automatically emitting `native/index.js` and `native/index.d.ts`.
   - **No `nightly` Rust, no `electron-rebuild` recompilation per Electron release, and no legacy C or C++ Node header gymnastics**: Node-API (`napi8`) is ABI-stable across Node.js and Electron versions.
2. **Hardened Electron Process Isolation (`electron/`)**
   - Native `.node` binaries are loaded **exclusively in the Electron Main process** (`electron/main.ts`), never directly inside the Renderer or an unsandboxed Preload.
   - `BrowserWindow` runs with `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, `webSecurity: true`, default-deny session permissions, strict Content-Security-Policy (`index.html`), popup denial, and navigation guards.
   - End-to-end compile-time type safety flows from Rust `#[napi]` signatures → generated `native/index.d.ts` → `electron/ipc-channels.ts` → `electron/main.ts` & `electron/preload.ts` → `src/App.tsx`.
3. **Fast Modern Frontend & Packaging (`Vite 8` + `React 19` + `TypeScript 7` + `electron-builder`)**
   - Sub-100 ms production bundling with Vite 8, unit tests via Vitest + Testing Library, headless real-Electron IPC round-trip verification (`npm run smoke:electron`), and `.asar`-unpacked native addon packaging (`asarUnpack: ["native/*.node"]`).

---

## Built-In Interactive Capabilities (`src/App.tsx`)

The template ships with three self-contained vertical slices demonstrating common desktop FFI patterns:

| Slice | Rust Implementation (`crates/backend`) | N-API & IPC Pattern |
| :--- | :--- | :--- |
| **01 · Scalar & UTF-8 Marshalling** | `example_add(f64, f64)` & `example_concat(&str, &str)` (`🍣sushi🍣`, `🌶habanero🌶`) | Direct scalar & multi-byte UTF-8 marshalling |
| **02 · Zero-Copy Binary Pipeline** | `analyze_bytes(&[u8])` (64-bit FNV-1a + stats) & `xor_transform(&[u8], u8)` | Raw `Uint8Array` transfer without JSON array boxing |
| **03 · Off-Thread Worker Pool** | `heavy_compute(u32)` (exact `u128` Fibonacci up to `F(180)` + prime sieve) | `AsyncTask<HeavyComputeTask>` on libuv's thread pool (zero UI freeze) |

---

## Prerequisites

- **Rust** `1.100.1` or newer (`stable` toolchain via [rustup](https://rustup.rs/))
  - On Windows: standard MSVC build tools (same prerequisite as standard `x86_64-pc-windows-msvc` / `aarch64-pc-windows-msvc` Rust).
- **Node.js** `22` or `24+` (with `npm`)

---

## Quick Start

This repository works **out of the box** with both GitHub's **"Use this template"** workflow (or `git clone`) and **`cargo-generate`**.

### Option A: GitHub "Use this template" or `git clone`

Click **"Use this template" → "Create a new repository"** on GitHub (or clone directly), then run:

```sh
git clone https://github.com/<your-account>/<your-repo>.git
cd <your-repo>

npm install
npm run dev
```

### Option B: `cargo-generate`

If you have [`cargo-generate`](https://github.com/cargo-generate/cargo-generate) (`>= 0.20.0`) installed, it will prompt for a project name and automatically rename the workspace crates via `.cargo-generate/post-generate.rhai`:

```sh
cargo generate --git https://github.com/usagi/template-rust-backend-with-electron-frontend.git
cd <your-project-name>

npm install
npm run dev
```

---

## Scripts Reference

| Command | Description |
| :--- | :--- |
| `npm run dev` | Builds the debug N-API `.node` addon + Electron scripts, starts Vite HMR, and launches Electron |
| `npm run build:napi` | Compiles `crates/napi-bridge` (`--release`) into `native/*.node` and regenerates `native/index.d.ts` |
| `npm run build` | Builds release N-API addon, Vite production bundle (`dist/`), and Electron scripts (`dist-electron/`) |
| `npm test` | Runs both Rust backend unit tests (`cargo test --workspace`) and Frontend tests (`vitest run`) |
| `npm run typecheck` | Type-checks Renderer (`tsconfig.json`) and Electron Main/Preload (`tsconfig.electron.json`) |
| `npm run smoke:electron` | Boots headless Electron (`sandbox: true`) and verifies live Renderer ⇄ Main ⇄ N-API ⇄ Rust round-trips |
| `npm run pack` | Builds all layers and creates an unpacked desktop app directory under `release/` via `electron-builder` |
| `npm run dist` | Builds all layers and packages platform installers / bundles under `release/` |
| `cargo run -p rust-electron-app-backend --example standalone_cli -- 120` | Runs `crates/backend` directly as a pure-Rust native CLI binary without Electron or Node.js |

---

## Examples & Practical Recipes

- **Standalone Pure-Rust CLI Example**: [`crates/backend/examples/standalone_cli.rs`](crates/backend/examples/standalone_cli.rs) demonstrates running the exact same domain crate (`crates/backend`) natively from the terminal without Node.js or Electron.
- **Production FFI Recipes**: [`docs/recipes.md`](docs/recipes.md) provides copy-paste patterns for:
  1. **Native OS File Dialog → Direct Rust `std::fs` Streaming** (processing multi-GB files in `64 KiB` RAM without buffering in V8).
  2. **Streaming Real-Time Progress (`0% → 100%`)** from background Rust threads to React via `ThreadsafeFunction` and leak-safe Preload subscriptions.

---

## Repository Layout

```text
.
├── Cargo.toml                     # Rust workspace root (Edition 2024, resolver = "3")
├── crates/
│   ├── backend/                   # Pure safe Rust domain logic (#![forbid(unsafe_code)])
│   │   └── src/lib.rs
│   └── napi-bridge/               # Thin napi-rs v3 cdylib marshalling & TypeScript generator
│       ├── build.rs
│       └── src/lib.rs
├── native/                        # Generated .node binary + index.js + index.d.ts (gitignored)
├── electron/
│   ├── ipc-channels.ts            # Shared IPC channel constants & RustBackendApi interface
│   ├── main.ts                    # Hardened Electron Main process & ipcMain.handle bindings
│   └── preload.ts                 # Sandboxed contextBridge exposing window.rustBackend
├── src/
│   ├── env.d.ts                   # Window.rustBackend global typing
│   ├── main.tsx                   # React 19 entry point
│   ├── App.tsx                    # Interactive FFI / Uint8Array / AsyncTask showcase UI
│   ├── App.css                    # Dark/light adaptive styles
│   └── App.test.tsx               # Vitest + Testing Library unit tests
├── index.html                     # Vite HTML entry with strict Content-Security-Policy
├── vite.config.mts                # Vite 8 & Vitest configuration
├── cargo-generate.toml            # Optional cargo-generate configuration
└── .cargo-generate/
    └── post-generate.rhai         # Renames crate packages when generated via cargo-generate
```

---

## Adding Your Own Rust Feature in 4 Steps

1. **Implement pure Rust logic** in [`crates/backend/src/lib.rs`](crates/backend/src/lib.rs) and add a fast native `#[test]`.
2. **Expose it via `#[napi]`** in [`crates/napi-bridge/src/lib.rs`](crates/napi-bridge/src/lib.rs), then run `npm run build:napi` to regenerate `native/index.d.ts`.
3. **Wire the typed IPC channel** in [`electron/ipc-channels.ts`](electron/ipc-channels.ts), [`electron/main.ts`](electron/main.ts), and [`electron/preload.ts`](electron/preload.ts).
4. **Call `window.rustBackend.<yourMethod>(...)`** from React in [`src/App.tsx`](src/App.tsx).

---

## Heritage & Legacy Editions

This template originally pioneered Rust + Electron desktop integration in 2020 across `node-ffi-napi` and `NEON` (see [usagi/neon-vs-node-ffi-napi](https://github.com/usagi/neon-vs-node-ffi-napi)). Those historical snapshots remain preserved as Git tags (`legacy-neon` and `legacy-node-ffi-napi`) for archival reference, while `main` provides the modern `napi-rs` v3 + Electron sandboxed architecture (also fulfilling the `node-bindgen` / proc-macro ergonomic FFI request from [#6](https://github.com/usagi/template-rust-backend-with-electron-frontend/issues/6)).

---

## License

[MIT](LICENSE)

> **Note for Template Users:** The MIT license applies solely to this template repository itself. It is not copyleft — you are completely free to replace `LICENSE`, `README.md`, `package.json`, and `Cargo.toml` metadata and distribute applications derived from this template under **any license of your choice** (proprietary or open-source).

## Author

USAGI.NETWORK <https://usagi.network/>
