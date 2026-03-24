import { invoke, convertFileSrc } from "@tauri-apps/api/core";
import { useState, useEffect } from "react";
import { debugLog } from "../utils/logger";

interface PendingScreenshotData {
  id: string;
  filename: string;
  file_path: string;
}

interface PendingScreenshotPromptProps {
  data: PendingScreenshotData;
  onClose: () => void;
}

export default function PendingScreenshotPrompt({ data, onClose }: PendingScreenshotPromptProps) {
  const [processing, setProcessing] = useState(false);
  const [notes, setNotes] = useState("");

  const handleAddToVault = async () => {
    setProcessing(true);
    try {
      await invoke("add_pending_screenshot_to_vault", {
        pendingId: data.id,
        notes: notes.trim() || null,
      });
      debugLog("Screenshot added to vault");
      onClose();

      // Minimize the window so user can get back to work
      await invoke("minimize_window");
    } catch (error) {
      console.error("Failed to add screenshot to vault:", error);
      alert(`Failed to add screenshot to vault: ${error}`);
    } finally {
      setProcessing(false);
    }
  };

  const handleDismiss = async () => {
    setProcessing(true);
    try {
      // Don't delete the file, just dismiss from pending list
      await invoke("dismiss_pending_screenshot", {
        pendingId: data.id,
        deleteFile: false,
      });
      debugLog("Screenshot dismissed");
      onClose();

      // Minimize the window so user can get back to work
      await invoke("minimize_window");
    } catch (error) {
      console.error("Failed to dismiss screenshot:", error);
      alert(`Failed to dismiss screenshot: ${error}`);
    } finally {
      setProcessing(false);
    }
  };

  // Keyboard shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Esc to dismiss (works anywhere, even in textarea)
      if (e.key === "Escape" && !processing) {
        e.preventDefault();
        e.stopPropagation();
        handleDismiss();
      }
      // Enter to add to vault, Shift+Enter for new line in textarea
      if (e.key === "Enter" && !processing) {
        const target = e.target as HTMLElement;
        const isTextarea = target?.tagName === 'TEXTAREA';

        // In textarea: Shift+Enter = new line, Enter = add to vault
        if (isTextarea && e.shiftKey) {
          // Allow default behavior (new line)
          return;
        }

        // Enter without Shift = add to vault (anywhere, including textarea)
        if (!e.shiftKey) {
          e.preventDefault();
          e.stopPropagation();
          handleAddToVault();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [processing, notes]);

  return (
    <div
      className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4"
      onClick={onClose}
    >
      <div
        className="bg-bg-elevated border border-border-emphasis rounded-2xl shadow-modal max-w-2xl w-full max-h-[90vh] overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="border-b border-border-subtle px-6 py-3">
          <h2 className="text-lg font-semibold text-text-primary">
            New Image Detected
          </h2>
        </div>

        {/* Content */}
        <div className="p-4 space-y-3 overflow-y-auto flex-1">
          {/* Screenshot Preview */}
          <div className="bg-bg-tertiary rounded-lg overflow-hidden border border-border-subtle">
            <img
              src={convertFileSrc(data.file_path)}
              alt={data.filename}
              className="w-full h-auto max-h-96 object-contain"
              onError={(e) => {
                e.currentTarget.style.display = "none";
                e.currentTarget.parentElement!.innerHTML =
                  '<div class="flex items-center justify-center p-8 text-text-tertiary">Failed to load image preview</div>';
              }}
            />
          </div>

          {/* Notes Field */}
          <div>
            <label htmlFor="notes" className="block text-sm font-medium text-text-secondary mb-2">
              Add notes (optional)
            </label>
            <textarea
              id="notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g., 'urgent', 'follow up Monday', 'bug in checkout flow'..."
              className="w-full px-3 py-2.5 bg-bg-secondary border border-border-subtle rounded-lg text-text-primary placeholder-text-placeholder focus:outline-none focus:ring-2 focus:ring-accent focus:border-transparent resize-none"
              rows={2}
              autoFocus
            />
            <div className="mt-2 p-2.5 bg-bg-tertiary/50 border border-border-subtle rounded text-xs text-text-tertiary">
              <span className="font-medium">Tip:</span> Add priority (<code className="px-1 rounded bg-bg-primary text-accent">urgent</code>), deadlines (<code className="px-1 rounded bg-bg-primary text-accent">due Friday</code>), reminders (<code className="px-1 rounded bg-bg-primary text-accent">remind me in 2 hours</code>), or context to help organize. Use <kbd className="px-1 rounded bg-bg-primary">Shift+Enter</kbd> for new line.
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="border-t border-border-subtle px-6 py-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-text-tertiary">
              Minimizes after selection so you can continue working
            </p>
            <div className="flex gap-2">
              <button
                onClick={handleDismiss}
                disabled={processing}
                className="btn-secondary disabled:opacity-50 flex items-center gap-2"
              >
                <span>Skip</span>
                <kbd className="px-1.5 py-0.5 text-xs bg-bg-tertiary border border-border-subtle rounded">Esc</kbd>
              </button>
              <button
                onClick={handleAddToVault}
                disabled={processing}
                className="btn-primary disabled:opacity-50 flex items-center gap-2"
              >
                <span>{processing ? "Adding..." : "Add to Vault"}</span>
                <kbd className="px-1.5 py-0.5 text-xs bg-white/20 border border-white/30 rounded">Enter</kbd>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
