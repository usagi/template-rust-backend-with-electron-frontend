import { contextBridge, ipcRenderer } from "electron";
import type { IpcChannel, RustBackendApi } from "./ipc-channels.js";

/**
 * NOTE: Under Electron `sandbox: true`, preload scripts can only `require("electron")`
 * (and a minimal set of Node shims), not sibling local `.js` modules.
 * Keeping channel literals typed against `IpcChannel` via `import type` preserves
 * compile-time channel verification with zero runtime local `require()` calls.
 */
const CHANNELS = {
	INFO: "backend:info",
	ADD: "backend:add",
	CONCAT: "backend:concat",
	ANALYZE_BYTES: "backend:analyze-bytes",
	XOR_TRANSFORM: "backend:xor-transform",
	HEAVY_COMPUTE: "backend:heavy-compute",
} as const satisfies Record<string, IpcChannel>;

const rustBackendApi: RustBackendApi = {
	getInfo: () => ipcRenderer.invoke(CHANNELS.INFO),
	add: (a, b) => ipcRenderer.invoke(CHANNELS.ADD, a, b),
	concat: (a, b) => ipcRenderer.invoke(CHANNELS.CONCAT, a, b),
	analyzeBytes: (payload) => ipcRenderer.invoke(CHANNELS.ANALYZE_BYTES, payload),
	xorTransform: (payload, key) =>
		ipcRenderer.invoke(CHANNELS.XOR_TRANSFORM, payload, key),
	heavyCompute: (n) => ipcRenderer.invoke(CHANNELS.HEAVY_COMPUTE, n),
};

contextBridge.exposeInMainWorld("rustBackend", Object.freeze(rustBackendApi));
