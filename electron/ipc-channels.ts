import type {
	JsBackendInfo,
	JsBufferStats,
	JsComputeReport,
} from "../native/index.js";

export type { JsBackendInfo, JsBufferStats, JsComputeReport };

export const IPC_CHANNELS = {
	INFO: "backend:info",
	ADD: "backend:add",
	CONCAT: "backend:concat",
	ANALYZE_BYTES: "backend:analyze-bytes",
	XOR_TRANSFORM: "backend:xor-transform",
	HEAVY_COMPUTE: "backend:heavy-compute",
} as const;

export type IpcChannel = (typeof IPC_CHANNELS)[keyof typeof IPC_CHANNELS];

/**
 * Strongly typed capability surface exposed to the sandboxed Renderer
 * via `contextBridge.exposeInMainWorld("rustBackend", api)`.
 */
export interface RustBackendApi {
	getInfo(): Promise<JsBackendInfo>;
	add(a: number, b: number): Promise<number>;
	concat(a: string, b: string): Promise<string>;
	analyzeBytes(payload: Uint8Array): Promise<JsBufferStats>;
	xorTransform(payload: Uint8Array, key: number): Promise<Uint8Array>;
	heavyCompute(n: number): Promise<JsComputeReport>;
}
