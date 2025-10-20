import { invoke, convertFileSrc } from "@tauri-apps/api/core";
import { useState, useEffect } from "react";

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
      console.log("Screenshot added to vault");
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
      console.log("Screenshot dismissed");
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
      // Esc to dismiss
      if (e.key === "Escape" && !processing) {
        e.preventDefault();
        e.stopPropagation(); // Prevent ESC from propagating to parent components
        handleDismiss();
      }
      // Enter to add to vault (Shift+Enter for new lines in textarea)
      if (e.key === "Enter" && !e.shiftKey && !processing) {
        e.preventDefault();
        e.stopPropagation(); // Prevent Enter from propagating to parent components
        handleAddToVault();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [processing, notes]); // Include dependencies so shortcuts use current state

  return (
    <div
      className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4"
      onClick={onClose}
    >
      <div
        className="bg-bg-elevated border border-border-emphasis rounded-2xl shadow-modal max-w-2xl w-full max-h-[90vh] overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="border-b border-border-subtle px-6 py-4">
          <h2 className="text-xl font-semibold text-text-primary">
            New Image Detected
          </h2>
          <p className="text-sm text-text-tertiary mt-1">
            Would you like to add this image to your vault?
          </p>
        </div>

        {/* Content */}
        <div className="p-6 space-y-4 overflow-y-auto flex-1">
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

          {/* Filename */}
          <div className="text-sm text-text-secondary">
            <span className="font-medium">Filename:</span>{" "}
            <span className="text-text-primary font-mono">{data.filename}</span>
          </div>

          {/* Info */}
          <div className="bg-bg-tertiary border border-border-subtle rounded-lg p-4">
            <p className="text-sm text-text-secondary">
              <strong className="text-text-primary">Add to Vault:</strong> Process this image with AI to extract text and tasks
            </p>
            <p className="text-sm text-text-secondary mt-2">
              <strong className="text-text-primary">Dismiss:</strong> Ignore this image (you can still manually scan for it later)
            </p>
            <div className="mt-3 pt-3 border-t border-border-subtle">
              <p className="text-xs text-text-tertiary">
                ℹ️ Afterthought will minimize after you click either button so you can continue your work
              </p>
            </div>
          </div>

          {/* Notes Field */}
          <div>
            <label htmlFor="notes" className="block text-sm font-medium text-text-primary mb-2">
              Notes (optional)
              <span className="ml-2 text-xs text-text-tertiary font-normal">
                (Shift+Enter for new line)
              </span>
            </label>
            <textarea
              id="notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Add context, priority, deadlines, or any other details..."
              className="w-full px-3 py-2 bg-bg-secondary border border-border-subtle rounded-lg text-text-primary placeholder-text-tertiary focus:outline-none focus:ring-2 focus:ring-accent focus:border-transparent resize-none"
              rows={3}
            />
            <div className="mt-2 p-3 bg-bg-tertiary/50 border border-border-subtle rounded-lg">
              <p className="text-xs text-text-secondary leading-relaxed">
                <span className="font-medium text-text-primary">💡 Pro tips:</span> Add context to help AI understand your image better:
              </p>
              <ul className="mt-2 space-y-1 text-xs text-text-tertiary">
                <li>• Set priority: <code className="text-accent bg-bg-primary px-1 rounded">high priority</code>, <code className="text-accent bg-bg-primary px-1 rounded">urgent</code></li>
                <li>• Add deadlines: <code className="text-accent bg-bg-primary px-1 rounded">due tomorrow</code>, <code className="text-accent bg-bg-primary px-1 rounded">deadline Friday</code></li>
                <li>• Add context: <code className="text-accent bg-bg-primary px-1 rounded">follow up with client</code>, <code className="text-accent bg-bg-primary px-1 rounded">review before meeting</code></li>
                <li>• Include relevant links for easy access later (e.g., URLs to related pages, tickets, or documents)</li>
              </ul>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="border-t border-border-subtle px-6 py-4 flex justify-end gap-3">
          <button
            onClick={handleDismiss}
            disabled={processing}
            className="btn-secondary disabled:opacity-50 flex items-center gap-2"
          >
            <span>Dismiss</span>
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
  );
}
