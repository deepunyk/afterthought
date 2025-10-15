import { useEffect } from "react";

interface KeyboardShortcutsProps {
  onClose: () => void;
}

export default function KeyboardShortcuts({ onClose }: KeyboardShortcutsProps) {
  // Handle ESC key to close modal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation(); // Prevent ESC from propagating to parent components
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-bg-elevated border border-border-emphasis rounded-xl shadow-modal max-w-md w-full max-h-[90vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-6 pb-4 border-b border-border-subtle flex-shrink-0">
          <h2 className="text-xl font-semibold text-text-primary">Keyboard Shortcuts</h2>
          <button
            onClick={onClose}
            className="text-text-tertiary hover:text-text-primary text-2xl leading-none transition-colors"
            title="Close"
          >
            ×
          </button>
        </div>

        <div className="overflow-y-auto flex-1 p-6">
          <div className="space-y-5">
          {/* Global shortcuts */}
          <div className="bg-bg-secondary rounded-lg p-4 border border-border-subtle">
            <h3 className="text-sm font-semibold text-text-primary mb-3 flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-accent"></span>
              Global
            </h3>
            <div className="space-y-2">
              <ShortcutRow keys={["Ctrl", "K"]} description="Search images and tasks" />
              <ShortcutRow keys={["N"]} description="Create new task" />
              <ShortcutRow keys={["?"]} description="Show keyboard shortcuts" />
              <ShortcutRow keys={["Esc"]} description="Close modal / Cancel" />
            </div>
          </div>

          {/* Task List */}
          <div className="bg-bg-secondary rounded-lg p-4 border border-border-subtle">
            <h3 className="text-sm font-semibold text-text-primary mb-3 flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-accent"></span>
              Task List
            </h3>
            <div className="space-y-2">
              <ShortcutRow keys={["↑", "↓"]} description="Navigate tasks" />
              <ShortcutRow keys={["D"]} description="Toggle complete" />
              <ShortcutRow keys={["Enter"]} description="Open task" />
              <ShortcutRow keys={["Del"]} description="Delete task" />
            </div>
          </div>

          {/* Image/Task navigation */}
          <div className="bg-bg-secondary rounded-lg p-4 border border-border-subtle">
            <h3 className="text-sm font-semibold text-text-primary mb-3 flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-accent"></span>
              Image/Task Detail
            </h3>
            <div className="space-y-2">
              <ShortcutRow keys={["←"]} description="Previous" />
              <ShortcutRow keys={["→"]} description="Next" />
              <ShortcutRow keys={["D"]} description="Mark task as done" />
              <ShortcutRow keys={["E"]} description="Edit task" />
            </div>
          </div>

          {/* Editing */}
          <div className="bg-bg-secondary rounded-lg p-4 border border-border-subtle">
            <h3 className="text-sm font-semibold text-text-primary mb-3 flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-accent"></span>
              Task Form
            </h3>
            <div className="space-y-2">
              <ShortcutRow keys={["Ctrl", "Enter"]} description="Create/Save task" />
              <ShortcutRow keys={["1", "2", "3"]} description="Set priority (Low/Med/High)" />
            </div>
          </div>

          {/* Search */}
          <div className="bg-bg-secondary rounded-lg p-4 border border-border-subtle">
            <h3 className="text-sm font-semibold text-text-primary mb-3 flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-accent"></span>
              Search
            </h3>
            <div className="space-y-2">
              <ShortcutRow keys={["↑", "↓"]} description="Navigate results" />
              <ShortcutRow keys={["Enter"]} description="Select result" />
            </div>
          </div>
          </div>
        </div>

        <div className="p-6 pt-4 border-t border-border-subtle flex-shrink-0">
          <button onClick={onClose} className="btn-primary w-full">
            Got it!
          </button>
        </div>
      </div>
    </div>
  );
}

interface ShortcutRowProps {
  keys: string[];
  description: string;
}

function ShortcutRow({ keys, description }: ShortcutRowProps) {
  return (
    <div className="flex items-center justify-between text-sm">
      <span className="text-text-secondary">{description}</span>
      <div className="flex items-center gap-1">
        {keys.map((key, i) => (
          <span key={i} className="flex items-center gap-1">
            <kbd className="px-2 py-1 bg-bg-tertiary text-text-primary rounded border border-border-subtle font-mono text-xs">
              {key}
            </kbd>
            {i < keys.length - 1 && <span className="text-text-tertiary">+</span>}
          </span>
        ))}
      </div>
    </div>
  );
}
