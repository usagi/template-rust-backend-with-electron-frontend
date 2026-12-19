# Rust + Electron 実践レシピ集

[English](recipes.md) | **日本語**

テンプレート本体はクローン直後の見通しを保つため、同期 FFI・ゼロコピー `Uint8Array`・非同期 `AsyncTask` の3パターンに絞って収録しています。ここでは実務のデスクトップアプリ開発で次に必要になることが多い定番 2 パターンの実装レシピをまとめます。

---

## レシピ A: OS のファイル選択ダイアログで選んだ巨大ファイルを Rust の `std::fs` で直接ストリーミング処理する

### 設計上のポイント
- **V8 / JS メモリーを一切圧迫しない**: 数 GB のファイルを Node.js や Renderer の `ArrayBuffer` に読み込むのではなく、Main プロセスで選んだファイルパスをそのまま Rust の `std::fs::File` + `BufReader`（一定の `64 KiB` バッファー）で直接ストリーム処理します。
- **最小権限のセキュリティー境界**: サンドボックス化された Renderer から任意のパス文字列を受け取って開く API（`invoke("read-file", arbitraryPath)`）を作ると、万一 Renderer 側で XSS 等が起きた際に `~/.ssh/` 等の機密ファイルを読まれる原因になります。必ず `ipcMain.handle` 内で `dialog.showOpenDialog` を呼び出し、**ユーザーが明示的に選択したパスのみ**を Rust に渡してください。

### 1. 純粋 Rust 側のストリーミング処理（`crates/backend/src/lib.rs`）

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

/// 巨大ファイルをメモリーに全展開せず 64 KiB 単位でストリーミング走査します。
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

### 2. 非同期 N-API タスク化（`crates/napi-bridge/src/lib.rs`）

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

### 3. Main プロセスのダイアログ連携（`electron/main.ts`）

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

## レシピ B: Rust のワーカースレッドから React へ進捗（`0% → 100%`）をリアルタイム通知する

数秒〜数十秒かかる処理（メディア変換・アーカイブ展開・インデックス構築など）では、`napi::threadsafe_function::ThreadsafeFunction` を使うことで、任意の Rust スレッドから Main プロセス経由で React へ非同期イベントをストリーミング配信できます。

### 1. Rust スレッドからの進捗コールバック（`crates/napi-bridge/src/lib.rs`）

既存の `features = ["napi8"]` のままで `ThreadsafeFunction` が利用可能です。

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

### 2. Main プロセスから対象ウィンドウへ転送（`electron/main.ts`）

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

### 3. サンドボックス Preload での購読解除付き公開（`electron/preload.ts`）

生の `ipcRenderer.on` をそのまま公開せず、リスナー解除関数（`() => void`）を返すラッパーにすることで、React コンポーネント再マウント時のリークを防ぎます。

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

### 4. React 側の `useEffect` 購読（`src/App.tsx`）

```tsx
useEffect(() => {
	if (!window.rustBackend) return;
	const unsubscribe = window.rustBackend.onJobProgress((ev) => {
		setPercent(Math.round((ev.step / ev.total) * 100));
	});
	return unsubscribe;
}, []);
```
