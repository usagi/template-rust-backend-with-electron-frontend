/// <reference types="vite/client" />

import type { RustBackendApi } from "../electron/ipc-channels";

declare global {
	interface Window {
		rustBackend?: Readonly<RustBackendApi>;
	}
}

export {};
