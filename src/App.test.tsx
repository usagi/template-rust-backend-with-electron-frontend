import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RustBackendApi } from "../electron/ipc-channels";
import { App } from "./App";

function createMockRustBackend(): RustBackendApi {
	return {
		getInfo: vi.fn(async () => ({
			backendVersion: "rust-electron-app-backend 0.1.0",
			os: "windows",
			arch: "x86_64",
			pid: 4242,
		})),
		add: vi.fn(async (a: number, b: number) => a + b),
		concat: vi.fn(async (a: string, b: string) => `${a}${b}`),
		analyzeBytes: vi.fn(async (payload: Uint8Array) => ({
			byteLen: payload.byteLength,
			fnv1aHex: "cbf29ce484222325",
			minByte: 32,
			maxByte: 122,
			meanByte: 78.5,
		})),
		xorTransform: vi.fn(async (payload: Uint8Array, key: number) =>
			Uint8Array.from(payload, (b) => b ^ key),
		),
		heavyCompute: vi.fn(async (n: number) => ({
			inputN: n,
			fibDecimal: "5358359254990966640871840",
			primesFound: 3245,
			elapsedMicros: 142.8,
		})),
	};
}

describe("App", () => {
	beforeEach(() => {
		window.rustBackend = createMockRustBackend();
	});

	afterEach(() => {
		cleanup();
		delete window.rustBackend;
	});

	it("hydrates native runtime metadata and renders initial Rust calculations", async () => {
		render(<App />);

		await waitFor(() => {
			expect(screen.getByTestId("runtime-status").textContent).toContain(
				"rust-electron-app-backend 0.1.0",
			);
		});

		expect(screen.getByTestId("sum-output").textContent).toBe("3.25");
		expect(screen.getByTestId("concat-output").textContent).toBe("🍣sushi🍣");
		expect(screen.getByTestId("xor-restored").textContent).toBe(
			"USAGI.NETWORK · Rust 1.100.1 + Electron",
		);
		expect(screen.getByTestId("fib-output").textContent).toBe(
			"5358359254990966640871840",
		);
	});

	it("switches UTF-8 preset to habanero and updates concatenated output", async () => {
		render(<App />);

		await waitFor(() => {
			expect(screen.getByTestId("concat-output").textContent).toBe("🍣sushi🍣");
		});

		fireEvent.click(screen.getByRole("button", { name: /Habanero preset/i }));

		await waitFor(() => {
			expect(screen.getByTestId("concat-output").textContent).toBe(
				"🌶habanero🌶",
			);
		});
	});
});
