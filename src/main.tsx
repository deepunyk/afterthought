import React from "react";
import ReactDOM from "react-dom/client";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import App from "./App";
import SnippingOverlay from "./components/SnippingOverlay";
import "./index.css";

// Determine which component to render based on the window label
const currentWindow = getCurrentWebviewWindow();
const windowLabel = currentWindow.label;

const RootComponent = windowLabel === "snipping-overlay" ? SnippingOverlay : App;

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <RootComponent />
  </React.StrictMode>
);
