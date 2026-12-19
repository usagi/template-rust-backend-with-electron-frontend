import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./App.css";

const rootElement = document.getElementById("root");
if (!rootElement) {
	throw new Error("Missing #root mount element");
}

createRoot(rootElement).render(
	<StrictMode>
		<App />
	</StrictMode>,
);
