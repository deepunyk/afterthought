import { useEffect, useState, useCallback } from "react";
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
  const [notes, setNotes] = useState("");
  const [showNotes, setShowNotes] = useState(false);
  const currentWindow = getCurrentWebviewWindow();

  const handleMouseDown = (e: React.MouseEvent) => {
    // Don't start selection if clicking on interactive elements
    const target = e.target as HTMLElement;
    if (
      target.closest('button') ||
      target.closest('textarea') ||
      target.closest('input')
    ) {
      return;
    }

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

  const handleCapture = useCallback(async () => {
    if (!selection || isCapturing) {
      console.log("handleCapture called but blocked:", { selection: !!selection, isCapturing });
      return;
    }

    console.log("Starting capture with selection:", selection);
    setIsCapturing(true);

    // Calculate normalized coordinates (in CSS pixels)
    const x = Math.min(selection.startX, selection.currentX);
    const y = Math.min(selection.startY, selection.currentY);
    const width = Math.abs(selection.currentX - selection.startX);
    const height = Math.abs(selection.currentY - selection.startY);

    console.log("Calculated dimensions:", { x, y, width, height });

    try {
      // Convert CSS pixels to physical pixels using device pixel ratio
      // This handles Windows display scaling (125%, 150%, 200%, etc.)
      const scale = window.devicePixelRatio;
      const physicalX = Math.round(x * scale);
      const physicalY = Math.round(y * scale);
      const physicalWidth = Math.round(width * scale);
      const physicalHeight = Math.round(height * scale);

      console.log("Calling backend with physical coords:", {
        physicalX,
        physicalY,
        physicalWidth,
        physicalHeight,
        notes: notes.trim() || null
      });

      // Call Rust backend to capture region (from pre-captured full screen)
      await invoke("capture_snip_region", {
        x: physicalX,
        y: physicalY,
        width: physicalWidth,
        height: physicalHeight,
        notes: notes.trim() || null
      });

      console.log("Capture successful, closing window");
      // Close overlay
      await currentWindow.close();
    } catch (error) {
      console.error("Capture failed:", error);
      setIsCapturing(false);
      alert(`Failed to capture screenshot: ${error}`);
    }
  }, [selection, isCapturing, notes, currentWindow]);

  const handleCancel = useCallback(async () => {
    await invoke("clear_snipping_capture");
    currentWindow.close();
  }, [currentWindow]);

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
      const target = e.target as HTMLElement;
      const isTextarea = target?.tagName === 'TEXTAREA';

      console.log("Key pressed:", e.key, {
        selection: !!selection,
        isCapturing,
        isTextarea,
        showNotes,
        shiftKey: e.shiftKey
      });

      if (e.key === "Escape") {
        // Close notes if open, otherwise close overlay
        if (showNotes && isTextarea) {
          e.preventDefault();
          setShowNotes(false);
          return;
        }
        // Clear the pre-captured screen from state
        handleCancel();
      } else if (e.key === "Enter") {
        console.log("Enter key detected, checking conditions...");

        // In textarea: Shift+Enter = new line, Enter = capture
        if (isTextarea && e.shiftKey) {
          console.log("Shift+Enter in textarea, allowing new line");
          // Allow default behavior (new line)
          return;
        }

        // Enter without Shift = capture
        if (!e.shiftKey && selection && !isCapturing) {
          const width = Math.abs(selection.currentX - selection.startX);
          const height = Math.abs(selection.currentY - selection.startY);
          console.log("Checking selection dimensions:", { width, height });

          if (width > 10 && height > 10) {
            console.log("Valid selection, capturing...");
            e.preventDefault();
            await handleCapture();
          } else {
            console.log("Selection too small to capture");
          }
        } else {
          console.log("Capture blocked:", {
            shiftKey: e.shiftKey,
            hasSelection: !!selection,
            isCapturing
          });
        }
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [selection, isCapturing, showNotes, handleCapture, handleCancel]);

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
            className="absolute rounded-lg shadow-2xl"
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
              zIndex: 50,
            }}
          >
            {/* Main toolbar row */}
            <div className="flex items-center gap-2 px-3 py-2">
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

            {/* Add Notes button */}
            <button
              onClick={() => setShowNotes(!showNotes)}
              disabled={isCapturing}
              className={`flex items-center gap-2 px-3 py-1.5 ${
                showNotes ? 'bg-gray-600' : 'bg-gray-700'
              } hover:bg-gray-600 disabled:opacity-50 text-white text-sm font-medium rounded-md transition-colors`}
              title="Add notes (optional)"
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
                  d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"
                />
              </svg>
              {notes.trim() ? `Notes (${notes.trim().length})` : 'Notes'}
            </button>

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

            {/* Expandable notes section */}
            {showNotes && (
              <div className="border-t border-gray-700 px-3 py-3">
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Add notes, context, or reminders (optional)..."
                  className="w-full px-3 py-2 bg-gray-800/50 border border-gray-600 rounded text-white placeholder-gray-400 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent resize-none"
                  rows={2}
                  autoFocus
                />
                <p className="mt-2 text-xs text-gray-400">
                  <span className="font-medium">Tip:</span> Add urgency, deadlines, or context. Use <kbd className="px-1 rounded bg-gray-700 text-gray-300">Shift+Enter</kbd> for new line, <kbd className="px-1 rounded bg-gray-700 text-gray-300">Enter</kbd> to capture.
                </p>
              </div>
            )}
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
