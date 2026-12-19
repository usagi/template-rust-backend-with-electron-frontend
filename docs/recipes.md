# Practical Rust + Electron Integration Recipes

**English** | [日本語](recipes.ja.md)

The starter template intentionally keeps its default codebase compact while demonstrating synchronous FFI, zero-copy `Uint8Array` slices, and off-thread `AsyncTask` workers. Below are two production-ready recipes for the most common desktop features teams add next.

---

## Recipe A: Native File Dialog → Streaming Multi-GB Files Directly in Rust

### Why This Pattern Matters
- **Zero V8 Memory Pressure**: Instead of reading large files into an `ArrayBuffer` in Node.js or the Renderer, Electron's Main process opens the native OS file picker and hands the selected path directly to Rust's `std::fs::File` + `BufReader` (`64 KiB` constant memory).
- **Capability Security**: Never accept raw filesystem paths from the sandboxed Renderer (`ipcRenderer.invoke("read-any-path", path)` would allow a compromised Renderer to read `~/.ssh/` or credentials). Always trigger `dialog.showOpenDialog` inside `ipcMain.handle` so only user-selected files reach Rust.

### 1. Pure Rust Streaming Logic (`crates/backend/src/lib.rs`)

```rust
use std::{
	fs::File,
	io::{self, BufReader, Read},
	path::Path,
};

pub struct FileDigest {
	pub file_name: String,
	pub total_bytes: u64,
	pub fnv1a_hex: String,
}

/// Streams an arbitrarily large file in 64 KiB chunks without loading it into memory.
pub fn stream_hash_file(path: &Path) -> io::Result<FileDigest> {
	let file = File::open(path)?;
	let mut reader = BufReader::with_capacity(64 * 1024, file);
	let mut buf = [0_u8; 64 * 1024];

	let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
	let mut total_bytes: u64 = 0;

	loop {
		let n = reader.read(&mut buf)?;
		if n == 0 {
			break;
		}
		total_bytes += n as u64;
		for &b in &buf[..n] {
			hash ^= u64::from(b);
			hash = hash.wrapping_mul(0x0100_0000_01b3);
		}
	}

	let file_name = path
		.file_name()
		.map_or_else(|| String::from("(unknown)"), |s| s.to_string_lossy().into_owned());

	Ok(FileDigest {
		file_name,
		total_bytes,
		fnv1a_hex: format!("{hash:016x}"),
	})
}
```

### 2. Async N-API Task (`crates/napi-bridge/src/lib.rs`)

```rust
use std::path::PathBuf;
use napi::{Env, Error, Result, Status, Task, bindgen_prelude::AsyncTask};
use napi_derive::napi;

#[napi(object)]
pub struct JsFileDigest {
	pub file_name: String,
	pub total_bytes: f64,
	#[napi(js_name = "fnv1aHex")]
	pub fnv1a_hex: String,
}

pub struct HashFileTask {
	path: PathBuf,
}

#[napi]
impl Task for HashFileTask {
	type Output = rust_electron_app_backend::FileDigest;
	type JsValue = JsFileDigest;

	fn compute(&mut self) -> Result<Self::Output> {
		rust_electron_app_backend::stream_hash_file(&self.path)
			.map_err(|e| Error::new(Status::GenericFailure, format!("I/O error: {e}")))
	}

	fn resolve(&mut self, _env: Env, out: Self::Output) -> Result<Self::JsValue> {
		Ok(JsFileDigest {
			file_name: out.file_name,
			total_bytes: out.total_bytes as f64,
			fnv1a_hex: out.fnv1a_hex,
		})
	}
}

#[napi]
pub fn hash_file_async(path: String) -> AsyncTask<HashFileTask> {
	AsyncTask::new(HashFileTask {
		path: PathBuf::from(path),
	})
}
```

### 3. Main Process Dialog Handler (`electron/main.ts`)

```ts
import { BrowserWindow, dialog, ipcMain } from "electron";
import * as native from "../native/index.js";

ipcMain.handle("backend:pick-and-hash-file", async (event) => {
	const owner = BrowserWindow.fromWebContents(event.sender);
	const result = owner
		? await dialog.showOpenDialog(owner, { properties: ["openFile"] })
		: await dialog.showOpenDialog({ properties: ["openFile"] });

	if (result.canceled || result.filePaths.length === 0) {
		return null;
	}
	return native.hashFileAsync(result.filePaths[0]);
});
```

---

## Recipe B: Streaming Real-Time Progress (`0% → 100%`) from Rust Threads to React

When a background Rust task runs for several seconds (media encoding, archive extraction, indexing), use `napi::threadsafe_function::ThreadsafeFunction` to push live progress events from any Rust OS thread to Electron's Main process, which forwards them to the Renderer via `webContents.send`.

### 1. Enable `napi4` Threadsafe Functions (`crates/napi-bridge/Cargo.toml`)

`features = ["napi8"]` already includes `ThreadsafeFunction` support out of the box!

```rust
use std::thread;
use std::time::Duration;
use napi::{
	Result,
	threadsafe_function::{ThreadsafeFunction, ThreadsafeFunctionCallMode},
};
use napi_derive::napi;

#[napi(object)]
pub struct JsProgressEvent {
	pub step: u32,
	pub total: u32,
	pub message: String,
}

#[napi(ts_args_type = "totalSteps: number, onProgress: (err: Error | null, event: JsProgressEvent) => void")]
pub fn start_job_with_progress(
	total_steps: u32,
	on_progress: ThreadsafeFunction<JsProgressEvent>,
) -> Result<()> {
	thread::spawn(move || {
		for step in 1..=total_steps {
			thread::sleep(Duration::from_millis(50));
			let event = JsProgressEvent {
				step,
				total: total_steps,
				message: format!("Processed batch {step}/{total_steps}"),
			};
			let _ = on_progress.call(Ok(event), ThreadsafeFunctionCallMode::NonBlocking);
		}
	});
	Ok(())
}
```

### 2. Forward Progress Events from Main Process (`electron/main.ts`)

```ts
ipcMain.handle("backend:start-job", (event, totalSteps: number) => {
	const sender = event.sender;
	native.startJobWithProgress(totalSteps, (err, progress) => {
		if (!err && !sender.isDestroyed()) {
			sender.send("backend:job-progress", progress);
		}
	});
});
```

### 3. Leak-Safe Subscription Wrapper in Sandboxed Preload (`electron/preload.ts`)

Always return an explicit unsubscribe closure rather than exposing raw `ipcRenderer.on` to the Renderer:

```ts
onJobProgress: (callback: (event: JsProgressEvent) => void): (() => void) => {
	const listener = (_ipcEvent: Electron.IpcRendererEvent, payload: JsProgressEvent) => {
		callback(payload);
	};
	ipcRenderer.on("backend:job-progress", listener);
	return () => {
		ipcRenderer.removeListener("backend:job-progress", listener);
	};
},
```

### 4. Subscribe Cleanly in React (`src/App.tsx`)

```tsx
useEffect(() => {
	if (!window.rustBackend) return;
	const unsubscribe = window.rustBackend.onJobProgress((ev) => {
		setPercent(Math.round((ev.step / ev.total) * 100));
	});
	return unsubscribe;
}, []);
```
