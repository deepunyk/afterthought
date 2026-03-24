import { useEffect, useState, useCallback } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";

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
  const [isLoadingBackground, setIsLoadingBackground] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [notes, setNotes] = useState("");
  const [showNotes, setShowNotes] = useState(false);
  const currentWindow = getCurrentWebviewWindow();

  const handleMouseDown = (e: React.MouseEvent) => {
    // Don't start selection if clicking on interactive elements
    const target = e.target as HTMLElement;
    if (
      target.closest('button') ||
      target.closest('textarea') ||
      target.closest('input') ||
      target.closest('[data-toolbar]')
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
    if (!selection || isSubmitting) return;

    setIsSubmitting(true);

    // Calculate normalized coordinates (in CSS pixels)
    const x = Math.min(selection.startX, selection.currentX);
    const y = Math.min(selection.startY, selection.currentY);
    const width = Math.abs(selection.currentX - selection.startX);
    const height = Math.abs(selection.currentY - selection.startY);

    // Convert CSS pixels to physical pixels
    const scale = window.devicePixelRatio;
    const physicalX = Math.round(x * scale);
    const physicalY = Math.round(y * scale);
    const physicalWidth = Math.round(width * scale);
    const physicalHeight = Math.round(height * scale);

    try {
      const capturePromise = invoke("capture_snip_region", {
        x: physicalX,
        y: physicalY,
        width: physicalWidth,
        height: physicalHeight,
        notes: notes.trim() || null
      });
      void currentWindow.close();
      await capturePromise;
    } catch (error) {
      console.error("Capture failed:", error);
      setIsSubmitting(false);
    }
  }, [selection, notes, currentWindow, isSubmitting]);

  const handleCancel = useCallback(async () => {
    if (isSubmitting) return;

    setIsSubmitting(true);

    try {
      void invoke("clear_snipping_capture");
      void currentWindow.close();
    } catch (error) {
      console.error("Failed to clear capture:", error);
      setIsSubmitting(false);
    }
  }, [currentWindow, isSubmitting]);

  const handleReset = useCallback(() => {
    if (isSubmitting) return;
    setSelection(null);
    setIsDrawing(false);
    setNotes("");
    setShowNotes(false);
  }, [isSubmitting]);

  useEffect(() => {
    // Load the captured screen directly from backend state.
    const loadBackground = async () => {
      try {
        const previewDataUrl = await invoke<string>("get_snipping_preview_data");
        setBackgroundImage(previewDataUrl);
        setIsLoadingBackground(false);
      } catch (error) {
        console.error("Failed to load background:", error);
        // Retry once in case the overlay mounted before the state read completed.
        setTimeout(async () => {
          try {
            const previewDataUrl = await invoke<string>("get_snipping_preview_data");
            setBackgroundImage(previewDataUrl);
            setIsLoadingBackground(false);
          } catch (retryError) {
            console.error("Retry failed:", retryError);
            setIsLoadingBackground(false);
          }
        }, 500);
      }
    };

    loadBackground();

    // Handle keyboard shortcuts
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const isTextarea = target?.tagName === 'TEXTAREA';

      if (e.key === "Escape") {
        // Close notes if open, otherwise close overlay
        if (showNotes && isTextarea) {
          e.preventDefault();
          setShowNotes(false);
          return;
        }
        e.preventDefault();
        handleCancel();
      } else if (e.key === "Enter" && selection) {
        // In textarea: Shift+Enter for new line, Enter to save
        if (isTextarea) {
          if (e.shiftKey) {
            // Allow default behavior (new line)
            return;
          } else {
            // Enter without Shift = save
            e.preventDefault();
            const width = Math.abs(selection.currentX - selection.startX);
            const height = Math.abs(selection.currentY - selection.startY);
            if (width > 10 && height > 10) {
              handleCapture();
            }
          }
        } else {
          // Outside textarea: Enter = save
          const width = Math.abs(selection.currentX - selection.startX);
          const height = Math.abs(selection.currentY - selection.startY);
          if (width > 10 && height > 10) {
            e.preventDefault();
            handleCapture();
          }
        }
      }
    };

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [selection, showNotes, handleCapture, handleCancel]);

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
      className={`fixed inset-0 cursor-crosshair select-none transition-opacity duration-300 ${isLoadingBackground ? 'opacity-0' : 'opacity-100'}`}
      style={{
        backgroundImage: backgroundImage ? `url(${backgroundImage})` : "none",
        backgroundSize: "100% 100%",
        backgroundPosition: "0 0",
        backgroundRepeat: "no-repeat",
        backgroundColor: backgroundImage ? "transparent" : "#000",
      }}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
    >
      {/* Loading overlay - minimal now */}
      {isLoadingBackground && (
        <div className="absolute inset-0 bg-black flex items-center justify-center">
          {/* Spinner or nothing, since it should be fast */}
        </div>
      )}

      {/* Dark overlay */}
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
          {/* Clear cutout - shows original screen */}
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
              backgroundRepeat: "no-repeat",
              border: "3px solid #6366F1",
              boxShadow: "0 0 0 9999px rgba(0, 0, 0, 0.4), inset 0 0 0 1px rgba(255, 255, 255, 0.1)",
              pointerEvents: "none",
            }}
          />

          {/* Corner handles */}
          <div className="absolute w-3 h-3 bg-white border-2 border-accent rounded-sm" style={{ top: selectionRect.top - 6, left: selectionRect.left - 6, pointerEvents: "none", boxShadow: "0 1px 3px rgba(0, 0, 0, 0.5)" }} />
          <div className="absolute w-3 h-3 bg-white border-2 border-accent rounded-sm" style={{ top: selectionRect.top - 6, left: selectionRect.left + selectionRect.width - 6, pointerEvents: "none", boxShadow: "0 1px 3px rgba(0, 0, 0, 0.5)" }} />
          <div className="absolute w-3 h-3 bg-white border-2 border-accent rounded-sm" style={{ top: selectionRect.top + selectionRect.height - 6, left: selectionRect.left - 6, pointerEvents: "none", boxShadow: "0 1px 3px rgba(0, 0, 0, 0.5)" }} />
          <div className="absolute w-3 h-3 bg-white border-2 border-accent rounded-sm" style={{ top: selectionRect.top + selectionRect.height - 6, left: selectionRect.left + selectionRect.width - 6, pointerEvents: "none", boxShadow: "0 1px 3px rgba(0, 0, 0, 0.5)" }} />

          {/* Floating toolbar */}
          <div
            data-toolbar="true"
            className="absolute bg-bg-elevated border border-border rounded-lg shadow-modal"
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
              zIndex: 50,
            }}
            onMouseDown={(e) => e.stopPropagation()}
            onMouseUp={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Main toolbar row */}
            <div className="flex items-center gap-2 px-3 py-2.5">
              {/* Reset button */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleReset();
                }}
                className="btn-secondary text-sm"
                title="Reset selection"
                disabled={isSubmitting}
              >
                Reset
              </button>

              {/* Notes button */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (!isSubmitting) {
                    setShowNotes(!showNotes);
                  }
                }}
                className={`btn-secondary text-sm ${showNotes ? 'bg-bg-elevated border-accent' : ''
                  }`}
                disabled={isSubmitting}
              >
                Notes
              </button>

              {/* Save button */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void handleCapture();
                }}
                className="btn-primary text-sm flex items-center gap-2"
                disabled={isSubmitting}
              >
                <span>{isSubmitting ? "Saving..." : "Save"}</span>
                <kbd className="px-1.5 py-0.5 text-xs bg-white/20 border border-white/30 rounded">Enter</kbd>
              </button>

              {/* Cancel button */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void handleCancel();
                }}
                className="btn-secondary text-sm flex items-center gap-2"
                disabled={isSubmitting}
              >
                <span>Cancel</span>
                <kbd className="px-1.5 py-0.5 text-xs bg-bg-tertiary border border-border-subtle rounded">Esc</kbd>
              </button>
            </div>

            {/* Expandable notes section */}
            {showNotes && (
              <div className="border-t border-border-subtle px-3 py-3">
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g., 'urgent', 'follow up Monday', 'bug in checkout flow'..."
                  className="w-full px-3 py-2 bg-bg-primary border border-border rounded-lg text-sm text-text-primary placeholder:text-text-placeholder focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 transition-all resize-none"
                  rows={2}
                  autoFocus
                  disabled={isSubmitting}
                />
                <div className="mt-2 p-2 bg-bg-primary border border-border-subtle rounded text-xs text-text-tertiary">
                  <span className="font-medium">Tip:</span> Add priority (<code className="px-1 rounded bg-bg-tertiary text-accent">urgent</code>), deadlines (<code className="px-1 rounded bg-bg-tertiary text-accent">due Friday</code>), reminders (<code className="px-1 rounded bg-bg-tertiary text-accent">remind me in 2 hours</code>), or context to help organize.
                </div>
                <div className="mt-2 flex items-center gap-3 text-xs text-text-tertiary">
                  <span><kbd className="px-1.5 py-0.5 rounded bg-bg-tertiary text-text-secondary border border-border-subtle font-mono text-xs">Shift+Enter</kbd> new line</span>
                  <span><kbd className="px-1.5 py-0.5 rounded bg-bg-tertiary text-text-secondary border border-border-subtle font-mono text-xs">Esc</kbd> close notes</span>
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {/* Initial instructions - only show before selection */}
      {!hasSelection && !isDrawing && (
        <div
          className="absolute top-8 left-1/2 transform -translate-x-1/2 px-6 py-3 bg-bg-elevated border border-border rounded-lg shadow-modal"
        >
          <p className="text-white text-sm font-medium mb-2">
            Drag to select area
          </p>
          <p className="text-text-tertiary text-xs">
            Press <kbd className="px-1.5 py-0.5 rounded bg-bg-tertiary text-text-secondary border border-border-subtle font-mono text-xs">Esc</kbd> to cancel
          </p>
        </div>
      )}
    </div>
  );
}
