import { useCallback, useEffect, useMemo, useState } from "react";
import type {
	JsBackendInfo,
	JsBufferStats,
	JsComputeReport,
} from "../electron/ipc-channels";

function toHexPreview(bytes: Uint8Array, limit = 16): string {
	const head = Array.from(bytes.subarray(0, limit), (b) =>
		b.toString(16).padStart(2, "0"),
	).join(" ");
	return bytes.length > limit ? `${head} …` : head || "—";
}

export function App() {
	const backend = typeof window !== "undefined" ? window.rustBackend : undefined;

	const [info, setInfo] = useState<JsBackendInfo | null>(null);
	const [errorMessage, setErrorMessage] = useState<string | null>(null);

	// 1. Scalar & UTF-8 String FFI
	const [numA, setNumA] = useState<string>("-1.25");
	const [numB, setNumB] = useState<string>("4.5");
	const [sumResult, setSumResult] = useState<number | null>(null);

	const [strA, setStrA] = useState<string>("🍣su");
	const [strB, setStrB] = useState<string>("shi🍣");
	const [concatResult, setConcatResult] = useState<string>("");

	// 2. Zero-copy Uint8Array & Binary XOR round-trip
	const [binaryText, setBinaryText] = useState<string>(
		"USAGI.NETWORK · Rust 1.100.1 + Electron",
	);
	const [xorKeyHex, setXorKeyHex] = useState<string>("a5");
	const [bufferStats, setBufferStats] = useState<JsBufferStats | null>(null);
	const [maskedHex, setMaskedHex] = useState<string>("");
	const [restoredText, setRestoredText] = useState<string>("");

	// 3. Off-thread AsyncTask worker pool
	const [fibInput, setFibInput] = useState<number>(120);
	const [computeReport, setComputeReport] = useState<JsComputeReport | null>(
		null,
	);
	const [isComputing, setIsComputing] = useState<boolean>(false);
	const [uiFrameTick, setUiFrameTick] = useState<number>(0);

	// Continuous lightweight animation frame counter while async compute runs,
	// demonstrating that Electron's Renderer & Main threads never stall.
	useEffect(() => {
		if (!isComputing) {
			return;
		}
		let rafId = 0;
		const step = () => {
			setUiFrameTick((prev) => prev + 1);
			rafId = window.requestAnimationFrame(step);
		};
		rafId = window.requestAnimationFrame(step);
		return () => window.cancelAnimationFrame(rafId);
	}, [isComputing]);

	const runScalarAndString = useCallback(
		async (aRaw: string, bRaw: string, left: string, right: string) => {
			if (!backend) {
				return;
			}
			const parsedA = Number(aRaw);
			const parsedB = Number(bRaw);
			const [nextSum, nextConcat] = await Promise.all([
				Number.isFinite(parsedA) && Number.isFinite(parsedB)
					? backend.add(parsedA, parsedB)
					: Promise.resolve(Number.NaN),
				backend.concat(left, right),
			]);
			setSumResult(nextSum);
			setConcatResult(nextConcat);
		},
		[backend],
	);

	const runBinaryPipeline = useCallback(
		async (text: string, keyHex: string) => {
			if (!backend) {
				return;
			}
			const rawBytes = new TextEncoder().encode(text);
			const parsedKey = Number.parseInt(keyHex, 16);
			const safeKey =
				Number.isInteger(parsedKey) && parsedKey >= 0 && parsedKey <= 255
					? parsedKey
					: 0xa5;

			const [stats, masked] = await Promise.all([
				backend.analyzeBytes(rawBytes),
				backend.xorTransform(rawBytes, safeKey),
			]);
			const unmasked = await backend.xorTransform(masked, safeKey);

			setBufferStats(stats);
			setMaskedHex(toHexPreview(masked));
			setRestoredText(new TextDecoder().decode(unmasked));
		},
		[backend],
	);

	const runAsyncCompute = useCallback(
		async (n: number) => {
			if (!backend) {
				return;
			}
			setIsComputing(true);
			try {
				const report = await backend.heavyCompute(n);
				setComputeReport(report);
			} catch (err) {
				setErrorMessage(err instanceof Error ? err.message : String(err));
			} finally {
				setIsComputing(false);
			}
		},
		[backend],
	);

	useEffect(() => {
		if (!backend) {
			return;
		}
		let cancelled = false;
		void (async () => {
			try {
				const runtimeInfo = await backend.getInfo();
				if (cancelled) {
					return;
				}
				setInfo(runtimeInfo);
				await Promise.all([
					runScalarAndString("-1.25", "4.5", "🍣su", "shi🍣"),
					runBinaryPipeline("USAGI.NETWORK · Rust 1.100.1 + Electron", "a5"),
					runAsyncCompute(120),
				]);
			} catch (err) {
				if (!cancelled) {
					setErrorMessage(err instanceof Error ? err.message : String(err));
				}
			}
		})();
		return () => {
			cancelled = true;
		};
	}, [backend, runAsyncCompute, runBinaryPipeline, runScalarAndString]);

	useEffect(() => {
		void runScalarAndString(numA, numB, strA, strB);
	}, [numA, numB, strA, strB, runScalarAndString]);

	useEffect(() => {
		void runBinaryPipeline(binaryText, xorKeyHex);
	}, [binaryText, xorKeyHex, runBinaryPipeline]);

	const statusLabel = useMemo(() => {
		if (!backend) {
			return "Browser Preview Mode (Electron preload bridge unavailable)";
		}
		if (!info) {
			return "Connecting to native Rust addon…";
		}
		return `${info.backendVersion} · ${info.os}/${info.arch} · Main PID ${info.pid}`;
	}, [backend, info]);

	return (
		<div className="app-shell">
			<header className="topbar">
				<div className="brand-group">
					<span className="eyebrow">USAGI.NETWORK · Application Template</span>
					<h1>Rust Backend + Electron Frontend</h1>
					<p className="pipeline">
						<code>React 19 (sandbox: true)</code>
						<span aria-hidden="true">⇄</span>
						<code>Typed contextBridge IPC</code>
						<span aria-hidden="true">⇄</span>
						<code>Node-API (napi-rs v3)</code>
						<span aria-hidden="true">⇄</span>
						<code>Safe Rust 1.100.1</code>
					</p>
				</div>
				<div className="runtime-pill" data-connected={Boolean(info)}>
					<span className="status-dot" aria-hidden="true" />
					<span data-testid="runtime-status">{statusLabel}</span>
				</div>
			</header>

			{errorMessage ? (
				<div className="error-banner" role="alert">
					<strong>IPC Error:</strong> {errorMessage}
				</div>
			) : null}

			<main className="panel-grid">
				<section className="panel" aria-labelledby="panel-scalar-heading">
					<div className="panel-header">
						<span className="panel-tag">01 · Synchronous FFI</span>
						<h2 id="panel-scalar-heading">Scalar &amp; UTF-8 Marshalling</h2>
					</div>
					<p className="panel-desc">
						Direct <code>f64</code> arithmetic and multi-byte UTF-8 string
						concatenation executed in <code>crates/backend</code>.
					</p>

					<div className="field-row">
						<div className="field">
							<label htmlFor="num-a">Operand A (f64)</label>
							<input
								id="num-a"
								type="number"
								step="0.25"
								value={numA}
								onChange={(e) => setNumA(e.target.value)}
							/>
						</div>
						<div className="field">
							<label htmlFor="num-b">Operand B (f64)</label>
							<input
								id="num-b"
								type="number"
								step="0.25"
								value={numB}
								onChange={(e) => setNumB(e.target.value)}
							/>
						</div>
					</div>

					<dl className="readout-list">
						<div className="readout-item">
							<dt>example_add(a, b)</dt>
							<dd data-testid="sum-output">
								{sumResult !== null && Number.isFinite(sumResult)
									? sumResult
									: "—"}
							</dd>
						</div>
					</dl>

					<div className="field-row">
						<div className="field">
							<label htmlFor="str-a">Left UTF-8</label>
							<input
								id="str-a"
								type="text"
								value={strA}
								onChange={(e) => setStrA(e.target.value)}
							/>
						</div>
						<div className="field">
							<label htmlFor="str-b">Right UTF-8</label>
							<input
								id="str-b"
								type="text"
								value={strB}
								onChange={(e) => setStrB(e.target.value)}
							/>
						</div>
					</div>

					<div className="preset-row">
						<button
							type="button"
							className="ghost-button"
							onClick={() => {
								setStrA("🍣su");
								setStrB("shi🍣");
							}}
						>
							🍣 Sushi preset
						</button>
						<button
							type="button"
							className="ghost-button"
							onClick={() => {
								setStrA("🌶haba");
								setStrB("nero🌶");
							}}
						>
							🌶 Habanero preset
						</button>
					</div>

					<dl className="readout-list">
						<div className="readout-item">
							<dt>example_concat(a, b)</dt>
							<dd data-testid="concat-output">{concatResult || "—"}</dd>
						</div>
					</dl>
				</section>

				<section className="panel" aria-labelledby="panel-binary-heading">
					<div className="panel-header">
						<span className="panel-tag">02 · Zero-Copy Buffer</span>
						<h2 id="panel-binary-heading">Uint8Array &amp; Binary Transform</h2>
					</div>
					<p className="panel-desc">
						Passes raw <code>Uint8Array</code> buffers to Rust as{" "}
						<code>&amp;[u8]</code> slices without JSON array boxing.
					</p>

					<div className="field-row single">
						<div className="field">
							<label htmlFor="binary-input">UTF-8 Payload</label>
							<input
								id="binary-input"
								type="text"
								value={binaryText}
								onChange={(e) => setBinaryText(e.target.value)}
							/>
						</div>
						<div className="field narrow">
							<label htmlFor="xor-key">XOR Key (hex)</label>
							<input
								id="xor-key"
								type="text"
								maxLength={2}
								value={xorKeyHex}
								onChange={(e) => setXorKeyHex(e.target.value)}
							/>
						</div>
					</div>

					<dl className="readout-list">
						<div className="readout-item">
							<dt>Byte Length / FNV-1a (64-bit)</dt>
							<dd data-testid="fnv-output">
								{bufferStats
									? `${bufferStats.byteLen} B · 0x${bufferStats.fnv1aHex}`
									: "—"}
							</dd>
						</div>
						<div className="readout-item">
							<dt>Min / Max / Mean Byte</dt>
							<dd>
								{bufferStats
									? `${bufferStats.minByte} / ${bufferStats.maxByte} / ${bufferStats.meanByte.toFixed(1)}`
									: "—"}
							</dd>
						</div>
						<div className="readout-item">
							<dt>XOR Masked Bytes</dt>
							<dd>{maskedHex || "—"}</dd>
						</div>
						<div className="readout-item">
							<dt>Round-Trip Decoded</dt>
							<dd data-testid="xor-restored">{restoredText || "—"}</dd>
						</div>
					</dl>
				</section>

				<section
					className="panel panel-wide"
					aria-labelledby="panel-async-heading"
				>
					<div className="panel-header">
						<span className="panel-tag">03 · Off-Thread Worker Pool</span>
						<h2 id="panel-async-heading">
							Non-Blocking N-API <code>AsyncTask</code>
						</h2>
					</div>
					<p className="panel-desc">
						Executes exact 128-bit integer Fibonacci <code>F(n)</code> (beyond{" "}
						<code>Number.MAX_SAFE_INTEGER</code>) and a prime sieve on libuv’s
						background thread pool while keeping the UI thread responsive.
					</p>

					<div className="async-controls">
						<div className="field slider-field">
							<label htmlFor="fib-n">
								Sequence index <code>n = {fibInput}</code> (sieve up to{" "}
								{(fibInput * 250).toLocaleString("en-US")})
							</label>
							<input
								id="fib-n"
								type="range"
								min={10}
								max={180}
								value={fibInput}
								onChange={(e) => setFibInput(Number(e.target.value))}
							/>
						</div>
						<button
							type="button"
							className="primary-button"
							disabled={!backend || isComputing}
							onClick={() => void runAsyncCompute(fibInput)}
						>
							{isComputing ? "Running on worker…" : "Run AsyncTask"}
						</button>
					</div>

					<dl className="readout-list horizontal">
						<div className="readout-item">
							<dt>Exact u128 Fibonacci F({computeReport?.inputN ?? fibInput})</dt>
							<dd data-testid="fib-output">
								{computeReport ? computeReport.fibDecimal : "—"}
							</dd>
						</div>
						<div className="readout-item">
							<dt>Primes Sieved</dt>
							<dd>
								{computeReport
									? computeReport.primesFound.toLocaleString("en-US")
									: "—"}
							</dd>
						</div>
						<div className="readout-item">
							<dt>Rust Execution Time</dt>
							<dd>
								{computeReport
									? `${computeReport.elapsedMicros.toFixed(1)} µs`
									: "—"}
							</dd>
						</div>
						<div className="readout-item">
							<dt>UI rAF Frames Observed</dt>
							<dd>{uiFrameTick}</dd>
						</div>
					</dl>
				</section>
			</main>
		</div>
	);
}
