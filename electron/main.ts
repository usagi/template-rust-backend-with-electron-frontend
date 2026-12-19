import { app, BrowserWindow, ipcMain, session } from "electron";
import * as path from "node:path";
import * as native from "../native/index.js";
import { IPC_CHANNELS } from "./ipc-channels.js";

const isSmokeTest = process.argv.includes("--smoke-test");

function assertFiniteNumber(value: unknown, label: string): number {
	if (typeof value !== "number" || !Number.isFinite(value)) {
		throw new TypeError(`Expected finite number for ${label}`);
	}
	return value;
}

function assertString(value: unknown, label: string): string {
	if (typeof value !== "string") {
		throw new TypeError(`Expected string for ${label}`);
	}
	return value;
}

function assertUint8Array(value: unknown, label: string): Uint8Array {
	if (!(value instanceof Uint8Array)) {
		throw new TypeError(`Expected Uint8Array for ${label}`);
	}
	return value;
}

function registerIpcHandlers(): void {
	ipcMain.handle(IPC_CHANNELS.INFO, () => native.getBackendInfo());

	ipcMain.handle(IPC_CHANNELS.ADD, (_event, a: unknown, b: unknown) =>
		native.exampleAdd(assertFiniteNumber(a, "a"), assertFiniteNumber(b, "b")),
	);

	ipcMain.handle(IPC_CHANNELS.CONCAT, (_event, a: unknown, b: unknown) =>
		native.exampleConcat(assertString(a, "a"), assertString(b, "b")),
	);

	ipcMain.handle(IPC_CHANNELS.ANALYZE_BYTES, (_event, payload: unknown) =>
		native.analyzeBytes(assertUint8Array(payload, "payload")),
	);

	ipcMain.handle(
		IPC_CHANNELS.XOR_TRANSFORM,
		(_event, payload: unknown, key: unknown) => {
			const k = assertFiniteNumber(key, "key");
			if (!Number.isInteger(k) || k < 0 || k > 255) {
				throw new RangeError("Expected integer byte key in 0..=255");
			}
			return native.xorTransform(assertUint8Array(payload, "payload"), k);
		},
	);

	ipcMain.handle(IPC_CHANNELS.HEAVY_COMPUTE, (_event, n: unknown) => {
		const requested = assertFiniteNumber(n, "n");
		if (!Number.isInteger(requested) || requested < 0) {
			throw new RangeError("Expected non-negative integer for n");
		}
		return native.heavyComputeAsync(requested);
	});
}

function hardenSessionPermissions(): void {
	session.defaultSession.setPermissionRequestHandler(
		(_webContents, _permission, callback) => {
			callback(false);
		},
	);
}

async function runSmokeVerification(win: BrowserWindow): Promise<void> {
	try {
		const summary = await win.webContents.executeJavaScript(`
			(async () => {
				if (!window.rustBackend) {
					throw new Error("window.rustBackend was not exposed by preload");
				}
				const info = await window.rustBackend.getInfo();
				const sum = await window.rustBackend.add(-1.25, 4.5);
				const sushi = await window.rustBackend.concat("🍣su", "shi🍣");
				const payload = new TextEncoder().encode("USAGI.NETWORK");
				const stats = await window.rustBackend.analyzeBytes(payload);
				const masked = await window.rustBackend.xorTransform(payload, 0xa5);
				const restored = await window.rustBackend.xorTransform(masked, 0xa5);
				const restoredText = new TextDecoder().decode(restored);
				const compute = await window.rustBackend.heavyCompute(100);
				return { info, sum, sushi, stats, restoredText, compute };
			})()
		`);

		if (
			summary.sum !== 3.25 ||
			summary.sushi !== "🍣sushi🍣" ||
			summary.restoredText !== "USAGI.NETWORK" ||
			summary.compute.fibDecimal !== "354224848179261915075"
		) {
			throw new Error(`Unexpected smoke-test payload: ${JSON.stringify(summary)}`);
		}

		process.stdout.write(`SMOKE_TEST_OK ${JSON.stringify(summary)}\n`);
		app.exit(0);
	} catch (err) {
		const msg = err instanceof Error ? err.stack ?? err.message : String(err);
		process.stderr.write(`SMOKE_TEST_FAILED ${msg}\n`);
		app.exit(1);
	}
}

async function createMainWindow(): Promise<BrowserWindow> {
	const win = new BrowserWindow({
		width: 1120,
		height: 820,
		minWidth: 760,
		minHeight: 600,
		show: !isSmokeTest,
		backgroundColor: "#0c0e12",
		icon: path.join(__dirname, "..", "assets", "icon.png"),
		webPreferences: {
			preload: path.join(__dirname, "preload.js"),
			contextIsolation: true,
			sandbox: true,
			nodeIntegration: false,
			webSecurity: true,
			spellcheck: false,
		},
	});

	// Block all popup windows and arbitrary top-level navigations.
	win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
	win.webContents.on("will-navigate", (event, targetUrl) => {
		const devUrl = process.env.VITE_DEV_SERVER_URL;
		if (devUrl && targetUrl.startsWith(devUrl)) {
			return;
		}
		event.preventDefault();
	});

	if (isSmokeTest) {
		win.webContents.once("did-finish-load", () => {
			void runSmokeVerification(win);
		});
	}

	const devServerUrl = process.env.VITE_DEV_SERVER_URL;
	if (devServerUrl) {
		await win.loadURL(devServerUrl);
	} else {
		await win.loadFile(path.join(__dirname, "..", "dist", "index.html"));
	}

	return win;
}

void app.whenReady().then(async () => {
	hardenSessionPermissions();
	registerIpcHandlers();
	await createMainWindow();

	app.on("activate", () => {
		if (BrowserWindow.getAllWindows().length === 0) {
			void createMainWindow();
		}
	});
});

app.on("window-all-closed", () => {
	if (process.platform !== "darwin") {
		app.quit();
	}
});
