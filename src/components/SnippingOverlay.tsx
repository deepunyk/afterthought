import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { convertFileSrc } from "@tauri-apps/api/core";

interface Selection {
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
}

export default function SnippingOverlay() {
  const [selection, setSelection] = useState<Selection | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [isCapturing, setIsCapturing] = useState(false);
  const [backgroundImage, setBackgroundImage] = useState<string | null>(null);
  const currentWindow = getCurrentWebviewWindow();

  const handleMouseDown = (e: React.MouseEvent) => {
    setIsDrawing(true);
    setSelection({
      startX: e.clientX,
      startY: e.clientY,
      currentX: e.clientX,
      currentY: e.clientY,
    });
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDrawing || !selection) return;

    setSelection({
      ...selection,
      currentX: e.clientX,
      currentY: e.clientY,
    });
  };

  const handleMouseUp = async () => {
    if (!selection) return;

    setIsDrawing(false);

    // Check minimum selection size (10x10 pixels) - auto-cancel if too small
    const width = Math.abs(selection.currentX - selection.startX);
    const height = Math.abs(selection.currentY - selection.startY);

    if (width < 10 || height < 10) {
      setSelection(null);
      return;
    }
  };

  const handleCapture = async () => {
    if (!selection || isCapturing) return;

    setIsCapturing(true);

    // Calculate normalized coordinates (in CSS pixels)
    const x = Math.min(selection.startX, selection.currentX);
    const y = Math.min(selection.startY, selection.currentY);
    const width = Math.abs(selection.currentX - selection.startX);
    const height = Math.abs(selection.currentY - selection.startY);

    try {
      // Convert CSS pixels to physical pixels using device pixel ratio
      // This handles Windows display scaling (125%, 150%, 200%, etc.)
      const scale = window.devicePixelRatio;
      const physicalX = Math.round(x * scale);
      const physicalY = Math.round(y * scale);
      const physicalWidth = Math.round(width * scale);
      const physicalHeight = Math.round(height * scale);

      // Call Rust backend to capture region (from pre-captured full screen)
      await invoke("capture_snip_region", {
        x: physicalX,
        y: physicalY,
        width: physicalWidth,
        height: physicalHeight
      });

      // Close overlay
      await currentWindow.close();
    } catch (error) {
      console.error("Capture failed:", error);
      setIsCapturing(false);
      alert(`Failed to capture screenshot: ${error}`);
    }
  };

  const handleCancel = async () => {
    await invoke("clear_snipping_capture");
    currentWindow.close();
  };

  useEffect(() => {
    // Load the pre-captured screenshot as background
    const loadBackground = async () => {
      try {
        const imagePath = await invoke<string>("get_snipping_preview_path");
        if (imagePath) {
          setBackgroundImage(convertFileSrc(imagePath));
        }
      } catch (error) {
        console.error("Failed to load background image:", error);
      }
    };

    loadBackground();

    // Handle keyboard shortcuts
    const handleKeyDown = async (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        // Clear the pre-captured screen from state
        await invoke("clear_snipping_capture");
        currentWindow.close();
      } else if (e.key === "Enter" && selection && !isCapturing) {
        // Capture on Enter key if valid selection exists
        const width = Math.abs(selection.currentX - selection.startX);
        const height = Math.abs(selection.currentY - selection.startY);
        if (width > 10 && height > 10) {
          e.preventDefault();
          handleCapture();
        }
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [currentWindow, selection, isCapturing]);

  // Calculate selection rectangle
  const selectionRect = selection
    ? {
        left: Math.min(selection.startX, selection.currentX),
        top: Math.min(selection.startY, selection.currentY),
        width: Math.abs(selection.currentX - selection.startX),
        height: Math.abs(selection.currentY - selection.startY),
      }
    : null;

  const hasSelection = selectionRect && selectionRect.width > 10 && selectionRect.height > 10;

  return (
    <div
      className="fixed inset-0 cursor-crosshair select-none"
      style={{
        backgroundImage: backgroundImage ? `url(${backgroundImage})` : "none",
        backgroundSize: "cover",
        backgroundPosition: "center",
        backgroundColor: backgroundImage ? "transparent" : "rgba(0, 0, 0, 0.4)",
      }}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
    >
      {/* Dimmed overlay - darkens everything except selection */}
      {backgroundImage && (
        <div
          className="absolute inset-0"
          style={{
            backgroundColor: "rgba(0, 0, 0, 0.4)",
            pointerEvents: "none",
          }}
        />
      )}

      {/* Selection area and controls */}
      {hasSelection && (
        <>
          {/* Clear selected area - shows original screen */}
          <div
            className="absolute"
            style={{
              left: selectionRect.left,
              top: selectionRect.top,
              width: selectionRect.width,
              height: selectionRect.height,
              backgroundColor: "transparent",
              backgroundImage: backgroundImage ? `url(${backgroundImage})` : "none",
              backgroundSize: `${window.innerWidth}px ${window.innerHeight}px`,
              backgroundPosition: `-${selectionRect.left}px -${selectionRect.top}px`,
              border: "3px solid #3b82f6",
              boxShadow: "0 0 0 9999px rgba(0, 0, 0, 0.4), inset 0 0 0 1px rgba(255, 255, 255, 0.1)",
              pointerEvents: "none",
            }}
          />

          {/* Corner handles */}
          {[
            { top: -6, left: -6 }, // top-left
            { top: -6, right: -6 }, // top-right
            { bottom: -6, left: -6 }, // bottom-left
            { bottom: -6, right: -6 }, // bottom-right
          ].map((pos, i) => (
            <div
              key={i}
              className="absolute w-3 h-3 bg-white border-2 border-blue-500 rounded-sm"
              style={{
                ...pos,
                ...(pos.left !== undefined
                  ? { left: selectionRect.left + pos.left }
                  : { left: selectionRect.left + selectionRect.width + (pos.right || 0) }),
                ...(pos.top !== undefined
                  ? { top: selectionRect.top + pos.top }
                  : { top: selectionRect.top + selectionRect.height + (pos.bottom || 0) }),
                pointerEvents: "none",
                boxShadow: "0 1px 3px rgba(0, 0, 0, 0.5)",
              }}
            />
          ))}

          {/* Floating toolbar */}
          <div
            className="absolute flex items-center gap-2 rounded-lg shadow-2xl"
            style={{
              left: selectionRect.left + selectionRect.width / 2,
              top: selectionRect.top + selectionRect.height + 16,
              transform: "translateX(-50%)",
              // Adjust if too close to bottom
              ...(selectionRect.top + selectionRect.height + 80 > window.innerHeight
                ? {
                    top: "auto",
                    bottom: window.innerHeight - selectionRect.top + 16,
                  }
                : {}),
              background: "rgba(17, 24, 39, 0.95)",
              backdropFilter: "blur(12px)",
              border: "1px solid rgba(255, 255, 255, 0.1)",
              padding: "8px 12px",
              zIndex: 50,
            }}
          >
            {/* Dimensions display */}
            <div className="flex items-center gap-2 px-3 py-1.5 text-sm text-gray-300 border-r border-gray-600">
              <svg
                className="w-4 h-4"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4"
                />
              </svg>
              <span className="font-mono text-xs">
                {selectionRect.width} × {selectionRect.height}
              </span>
            </div>

            {/* Capture button */}
            <button
              onClick={handleCapture}
              disabled={isCapturing}
              className="flex items-center gap-2 px-4 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-800 disabled:opacity-50 text-white text-sm font-medium rounded-md transition-colors"
              title="Capture selection (Enter)"
            >
              <svg
                className="w-4 h-4"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M5 13l4 4L19 7"
                />
              </svg>
              {isCapturing ? "Capturing..." : "Capture"}
              {!isCapturing && (
                <span className="ml-1 px-1.5 py-0.5 text-xs bg-blue-500 rounded font-mono">
                  ↵
                </span>
              )}
            </button>

            {/* Cancel button */}
            <button
              onClick={handleCancel}
              disabled={isCapturing}
              className="flex items-center gap-2 px-4 py-1.5 bg-gray-700 hover:bg-gray-600 disabled:opacity-50 text-white text-sm font-medium rounded-md transition-colors"
              title="Cancel snipping (Esc)"
            >
              <svg
                className="w-4 h-4"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M6 18L18 6M6 6l12 12"
                />
              </svg>
              Cancel
              {!isCapturing && (
                <span className="ml-1 px-1.5 py-0.5 text-xs bg-gray-600 rounded font-mono">
                  ESC
                </span>
              )}
            </button>
          </div>
        </>
      )}

      {/* Initial instructions - only show before selection */}
      {!hasSelection && !isDrawing && (
        <div
          className="absolute top-8 left-1/2 transform -translate-x-1/2 px-6 py-3 rounded-lg shadow-2xl"
          style={{
            background: "rgba(17, 24, 39, 0.95)",
            backdropFilter: "blur(12px)",
            border: "1px solid rgba(255, 255, 255, 0.1)",
          }}
        >
          <p className="text-white text-sm font-medium">
            Click and drag to select an area
          </p>
          <p className="text-gray-400 text-xs mt-1">
            Press <span className="text-gray-300 font-mono">ESC</span> to cancel
          </p>
        </div>
      )}
    </div>
  );
}
