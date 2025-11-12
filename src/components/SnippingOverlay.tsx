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

    // Calculate normalized coordinates (in CSS pixels)
    const x = Math.min(selection.startX, selection.currentX);
    const y = Math.min(selection.startY, selection.currentY);
    const width = Math.abs(selection.currentX - selection.startX);
    const height = Math.abs(selection.currentY - selection.startY);

    // Minimum size check (10x10 pixels)
    if (width < 10 || height < 10) {
      await invoke("clear_snipping_capture");
      await currentWindow.close();
      return;
    }

    try {
      // Convert CSS pixels to physical pixels using device pixel ratio
      // This handles Windows display scaling (125%, 150%, 200%, etc.)
      const scale = window.devicePixelRatio;
      const physicalX = Math.round(x * scale);
      const physicalY = Math.round(y * scale);
      const physicalWidth = Math.round(width * scale);
      const physicalHeight = Math.round(height * scale);

      console.log(`CSS coords: (${x}, ${y}, ${width}, ${height})`);
      console.log(`Physical coords: (${physicalX}, ${physicalY}, ${physicalWidth}, ${physicalHeight}), scale: ${scale}`);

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
      // Show error and close
      alert(`Failed to capture screenshot: ${error}`);
      await currentWindow.close();
    }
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

    // Handle ESC key to cancel snipping
    const handleKeyDown = async (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        // Clear the pre-captured screen from state
        await invoke("clear_snipping_capture");
        currentWindow.close();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [currentWindow]);

  // Calculate selection rectangle
  const selectionRect = selection
    ? {
        left: Math.min(selection.startX, selection.currentX),
        top: Math.min(selection.startY, selection.currentY),
        width: Math.abs(selection.currentX - selection.startX),
        height: Math.abs(selection.currentY - selection.startY),
      }
    : null;

  return (
    <div
      className="fixed inset-0 cursor-crosshair"
      style={{
        backgroundImage: backgroundImage ? `url(${backgroundImage})` : "none",
        backgroundSize: "cover",
        backgroundPosition: "center",
        backgroundColor: backgroundImage ? "transparent" : "rgba(0, 0, 0, 0.3)",
      }}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
    >
      {/* Semi-transparent dark overlay */}
      {backgroundImage && (
        <div
          className="absolute inset-0"
          style={{
            backgroundColor: "rgba(0, 0, 0, 0.3)",
            pointerEvents: "none",
          }}
        />
      )}

      {/* Selection rectangle */}
      {selectionRect && selectionRect.width > 0 && selectionRect.height > 0 && (
        <>
          {/* Clear area showing the actual screenshot */}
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
              border: "2px solid #0ea5e9",
              boxShadow: "0 0 0 9999px rgba(0, 0, 0, 0.3)",
              pointerEvents: "none",
            }}
          />

          {/* Dimension display */}
          <div
            className="absolute bg-blue-500 text-white text-xs px-2 py-1 rounded shadow-lg z-10"
            style={{
              left: selectionRect.left,
              top: Math.max(0, selectionRect.top - 28),
              pointerEvents: "none",
            }}
          >
            {selectionRect.width} × {selectionRect.height}
          </div>
        </>
      )}

      {/* Instructions */}
      <div className="absolute top-4 left-1/2 transform -translate-x-1/2 bg-black/70 text-white px-4 py-2 rounded shadow-lg z-10">
        Drag to select region • ESC to cancel
      </div>
    </div>
  );
}
