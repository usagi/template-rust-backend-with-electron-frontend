# template-rust-backend-with-electron-frontend

[English](README.md) | **日本語**

[![CI](https://github.com/usagi/template-rust-backend-with-electron-frontend/actions/workflows/ci.yml/badge.svg)](https://github.com/usagi/template-rust-backend-with-electron-frontend/actions/workflows/ci.yml)
[![Rust 1.100.1+](https://img.shields.io/badge/rust-1.100.1%2B-dea584?logo=rust)](https://www.rust-lang.org/)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**純粋な Safe Rust（`1.100.1`・Edition 2024）によるバックエンド**と、**プロセス分離・サンドボックスを徹底した Electron + Vite + React 19 + TypeScript フロントエンド**を、ABI 安定な **Node-API（`napi-rs` v3）** と自動生成される型定義で直結するデスクトップアプリケーション用テンプレートです。

![Application Screenshot](docs/screenshot.webp)

---

## アーキテクチャーの特長

```mermaid
flowchart LR
  subgraph Renderer["Electron Renderer (sandbox: true)"]
    UI["React 19 + Vite 8 (src/)"]
  end

  subgraph Preload["Sandboxed Preload"]
    CB["contextBridge (electron/preload.ts)"]
  end

  subgraph Main["Electron Main Process"]
    IPC["型付き ipcMain.handle (electron/main.ts)"]
    Addon["native/*.node (ABI 安定 Node-API v8)"]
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

1. **2層分離の Rust ワークスペース（`Cargo.toml`, `resolver = "3"`）**
   - **`crates/backend`**: `#![forbid(unsafe_code)]` を課した純粋 Rust のドメイン・ビジネスロジック層です。Node.js や Electron への依存を一切持たないため、`cargo test` がネイティブ単体でミリ秒単位に完了し、将来 CLI・サーバー・WebAssembly 等へそのまま再利用できます。
   - **`crates/napi-bridge`**: **`napi-rs` v3**（`features = ["napi8"]`・Tokio 非依存の軽量構成）による極薄のマーシャリング層です。同期関数・ゼロコピー `Uint8Array` 参照（`&[u8]`）・libuv スレッドプール上の非同期 `AsyncTask` を公開し、`native/index.js` と `native/index.d.ts` を自動生成します。
   - **`nightly` コンパイラー不要・`electron-rebuild` 不要**: Node-API（`napi8`）は Node.js および Electron のバージョンを跨いで ABI 互換性が保証されているため、C や C++ の Node ヘッダー再ビルドに悩まされません。
2. **堅牢な Electron セキュリティー境界（`electron/`）**
   - ネイティブ `.node` アドオンは **Electron Main プロセス（`electron/main.ts`）でのみロード**し、Renderer や非サンドボックス Preload からは直接触らせません。
   - `BrowserWindow` は `contextIsolation: true`・`sandbox: true`・`nodeIntegration: false`・`webSecurity: true` で動作し、セッション権限の既定拒否・厳格な Content-Security-Policy（`index.html`）・ポップアップ抑止・任意ナビゲーション抑止を標準装備しています。
   - Rust の `#[napi]` 関数シグネチャー → 自動生成 `native/index.d.ts` → `electron/ipc-channels.ts` → `electron/main.ts` / `electron/preload.ts` → `src/App.tsx` まで、一気通貫で TypeScript の型検査が効きます。
3. **高速なフロントエンド開発環境とパッケージング（`Vite 8` + `React 19` + `TypeScript 7` + `electron-builder`）**
   - Vite 8 による高速 HMR と 100 ms 級の高速本番バンドル、Vitest + Testing Library による UI 単体テスト、実 Electron バイナリーを用いたヘッドレス IPC 往復検証（`npm run smoke:electron`）、および `.asar` 展開設定済み（`asarUnpack: ["native/*.node"]`）の `electron-builder` パッケージングを備えています。

---

## 同梱サンプル機能（`src/App.tsx`）

実用的なデスクトップ開発で頻出する3種類の FFI パターンを、そのまま動かして確かめられる形で実装してあります。

| セクション | Rust 側実装（`crates/backend`） | N-API / IPC パターン |
| :--- | :--- | :--- |
| **01 · Scalar & UTF-8 Marshalling** | `example_add(f64, f64)` / `example_concat(&str, &str)`（`🍣sushi🍣`, `🌶habanero🌶`） | スカラー値およびマルチバイト UTF-8 文字列の同期受け渡し |
| **02 · Zero-Copy Binary Pipeline** | `analyze_bytes(&[u8])`（64-bit FNV-1a ハッシュ・統計）・`xor_transform(&[u8], u8)` | JSON 配列化を介さない生の `Uint8Array` バイナリー転送 |
| **03 · Off-Thread Worker Pool** | `heavy_compute(u32)`（`u128` 厳密フィボナッチ `F(180)` + 素数篩） | libuv ワーカープール上の `AsyncTask`（UI スレッドを一切止めない非同期計算） |

---

## 必要環境

- **Rust** `1.100.1` 以降（[rustup](https://rustup.rs/) の `stable` ツールチェーン）
  - Windows 環境では標準の MSVC ビルドツール（通常の Rust `msvc` ターゲットと同じ前提のみ。旧来の `windows-build-tools` 等は不要です）
- **Node.js** `22` または `24` 以降（`npm` 同梱）

---

## クイックスタート

GitHub の **「Use this template」**（または `git clone`）と、**`cargo-generate`** の両方に対応しています。どちらの方法でもそのままビルド・起動できます。

### 方法 A: GitHub の「Use this template」または `git clone`

GitHub 上の **"Use this template" → "Create a new repository"** から新規リポジトリーを作成（または直接クローン）して実行します。

```sh
git clone https://github.com/<your-account>/<your-repo>.git
cd <your-repo>

npm install
npm run dev
```

### 方法 B: `cargo-generate` を使う場合

[`cargo-generate`](https://github.com/cargo-generate/cargo-generate)（`>= 0.20.0`）を利用すると、対話入力したプロジェクト名に合わせて `.cargo-generate/post-generate.rhai` がワークスペース内の crate 名を自動置換します。

```sh
cargo generate --git https://github.com/usagi/template-rust-backend-with-electron-frontend.git
cd <your-project-name>

npm install
npm run dev
```

---

## スクリプト一覧

| コマンド | 内容 |
| :--- | :--- |
| `npm run dev` | デバッグ版 N-API アドオンと Electron スクリプトをビルドし、Vite 開発サーバー（HMR）と Electron を同時起動します |
| `npm run build:napi` | `crates/napi-bridge` を `--release` ビルドして `native/*.node` と `native/index.d.ts` を生成します |
| `npm run build` | N-API アドオン・フロントエンド本番バンドル（`dist/`）・Electron スクリプト（`dist-electron/`）を一括ビルドします |
| `npm test` | Rust 側単体テスト（`cargo test --workspace`）とフロントエンド単体テスト（`vitest run`）を実行します |
| `npm run typecheck` | Renderer（`tsconfig.json`）と Electron Main/Preload（`tsconfig.electron.json`）の型検査を実行します |
| `npm run smoke:electron` | Electron 実機をヘッドレス（`sandbox: true`）で起動し、Renderer ⇄ Main ⇄ N-API ⇄ Rust の往復実行を自動検証します |
| `npm run pack` | 全レイヤーをビルドし、`electron-builder` で展開済みアプリ一式を `release/` に出力します |
| `npm run dist` | 全レイヤーをビルドし、OS 向け配布パッケージを `release/` に出力します |
| `cargo run -p rust-electron-app-backend --example standalone_cli -- 120` | Electron や Node.js を一切起動せず、`crates/backend` を純粋ネイティブ CLI として単体実行します |

---

## 使用例（Examples）と実践レシピ集

- **純粋 Rust 層の単体 CLI 使用例**: [`crates/backend/examples/standalone_cli.rs`](crates/backend/examples/standalone_cli.rs) — Electron 非依存に分離された `crates/backend` を、ターミナルからそのままネイティブバイナリーとして実行する最小サンプルです。
- **実務向け FFI レシピ集**: [`docs/recipes.ja.md`](docs/recipes.ja.md) に、クローン直後によく必要になる定番 2 パターンを収録しています：
  1. **OS ファイル選択ダイアログ → Rust `std::fs` 直接ストリーミング処理**（数 GB のファイルも V8 メモリーに載せず `64 KiB` 定数メモリーで高速走査）
  2. **Rust ワーカースレッドから React への進捗ストリーミング通知（`0% → 100%`）**（`ThreadsafeFunction` と購読解除付き Preload ラッパー）

---

## ディレクトリー構成

```text
.
├── Cargo.toml                     # Rust ワークスペース定義（Edition 2024, resolver = "3"）
├── crates/
│   ├── backend/                   # 純粋 Safe Rust のビジネスロジック層（#![forbid(unsafe_code)]）
│   │   └── src/lib.rs
│   └── napi-bridge/               # napi-rs v3 マーシャリング層 & TypeScript 型定義自動生成
│       ├── build.rs
│       └── src/lib.rs
├── native/                        # ビルド生成される .node バイナリー・index.js・index.d.ts（Git 管理外）
├── electron/
│   ├── ipc-channels.ts            # IPC チャンネル定数と RustBackendApi 型契約
│   ├── main.ts                    # Electron Main プロセス & ipcMain.handle 登録
│   └── preload.ts                 # サンドボックス対応 contextBridge（window.rustBackend 公開）
├── src/
│   ├── env.d.ts                   # Window.rustBackend のグローバル型宣言
│   ├── main.tsx                   # React 19 エントリーポイント
│   ├── App.tsx                    # FFI / Uint8Array / AsyncTask デモ画面
│   ├── App.css                    # ダーク・ライト自動対応スタイル
│   └── App.test.tsx               # Vitest + Testing Library 単体テスト
├── index.html                     # 厳格な Content-Security-Policy 付き HTML エントリー
├── vite.config.mts                # Vite 8 & Vitest 設定
├── cargo-generate.toml            # cargo-generate 用設定
└── .cargo-generate/
    └── post-generate.rhai         # cargo-generate 実行時の crate 名自動置換フック
```

---

## 独自機能を Rust で追加する 4 ステップ

1. [`crates/backend/src/lib.rs`](crates/backend/src/lib.rs) に純粋 Rust の関数・構造体と `#[test]` を実装します。
2. [`crates/napi-bridge/src/lib.rs`](crates/napi-bridge/src/lib.rs) に `#[napi]` ラッパーを追加し、`npm run build:napi` で `native/index.d.ts` を更新します。
3. [`electron/ipc-channels.ts`](electron/ipc-channels.ts)・[`electron/main.ts`](electron/main.ts)・[`electron/preload.ts`](electron/preload.ts) に型付き IPC チャンネルを 1 本追加します。
4. [`src/App.tsx`](src/App.tsx) から `await window.rustBackend.<メソッド名>(...)` を呼び出します。

---

## 歴史的経緯と旧世代タグについて

本テンプレートは 2020 年に `node-ffi-napi` 版および `NEON` 版として公開され、当時のベンチマーク比較（[usagi/neon-vs-node-ffi-napi](https://github.com/usagi/neon-vs-node-ffi-napi)）とともに多くの Rust + Electron プロジェクトの出発点となりました。旧世代の実装履歴はアーカイブ参照用として Git タグ（`legacy-neon`・`legacy-node-ffi-napi`）に保全し、`main` ブランチでは手続きマクロによる型定義自動生成（[#6](https://github.com/usagi/template-rust-backend-with-electron-frontend/issues/6) で要望されていた方向性の現代的到達点である `napi-rs` v3）と Electron サンドボックス構成へ全面刷新しています。

---

## ライセンス

[MIT](LICENSE)

> **テンプレート利用者の方へ:** MIT ライセンスはこのテンプレート自体にのみ適用されます（コピーレフトではありません）。本テンプレートから作成したあなたのアプリケーションでは、`LICENSE`・`README.md`・各種メタデータを自由に書き換え、**商用プロプライエタリー・任意のオープンソースライセンスを問わず自由なライセンス**を選択して配布できます。

## 制作

USAGI.NETWORK <https://usagi.network/>
