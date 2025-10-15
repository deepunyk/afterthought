import { useEffect, useMemo } from "react";
import { formatShortcut, getPlatform } from "../utils/keyboardShortcuts";

interface KeyboardShortcutsProps {
  onClose: () => void;
}

export default function KeyboardShortcuts({ onClose }: KeyboardShortcutsProps) {
  const platform = useMemo(() => getPlatform(), []);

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
              <ShortcutRow keys={["mod", "k"]} description="Search images and tasks" platform={platform} />
              <ShortcutRow keys={["n"]} description="Create new task" platform={platform} />
              <ShortcutRow keys={["?"]} description="Show keyboard shortcuts" platform={platform} />
              <ShortcutRow keys={["escape"]} description="Close modal / Cancel" platform={platform} />
            </div>
          </div>

          {/* Task List */}
          <div className="bg-bg-secondary rounded-lg p-4 border border-border-subtle">
            <h3 className="text-sm font-semibold text-text-primary mb-3 flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-accent"></span>
              Task List
            </h3>
            <div className="space-y-2">
              <ShortcutRow keys={["up", "down"]} description="Navigate tasks" platform={platform} />
              <ShortcutRow keys={["j", "k"]} description="Navigate tasks (vim)" platform={platform} />
              <ShortcutRow keys={["d"]} description="Toggle complete" platform={platform} />
              <ShortcutRow keys={["space"]} description="Toggle complete (alt)" platform={platform} />
              <ShortcutRow keys={["enter"]} description="Open task" platform={platform} />
              <ShortcutRow keys={["delete"]} description="Delete task" platform={platform} />
              <ShortcutRow keys={["backspace"]} description="Delete task (alt)" platform={platform} />
            </div>
          </div>

          {/* Image/Task navigation */}
          <div className="bg-bg-secondary rounded-lg p-4 border border-border-subtle">
            <h3 className="text-sm font-semibold text-text-primary mb-3 flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-accent"></span>
              Image/Task Detail
            </h3>
            <div className="space-y-2">
              <ShortcutRow keys={["left"]} description="Previous" platform={platform} />
              <ShortcutRow keys={["right"]} description="Next" platform={platform} />
              <ShortcutRow keys={["d"]} description="Toggle task done" platform={platform} />
              <ShortcutRow keys={["enter"]} description="Save edits" platform={platform} />
            </div>
          </div>

          {/* Task Form */}
          <div className="bg-bg-secondary rounded-lg p-4 border border-border-subtle">
            <h3 className="text-sm font-semibold text-text-primary mb-3 flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-accent"></span>
              Task Form
            </h3>
            <div className="space-y-2">
              <ShortcutRow keys={["enter"]} description="Create/Save task" platform={platform} />
              <ShortcutRow keys={["escape"]} description="Close form" platform={platform} />
            </div>
          </div>

          {/* Search */}
          <div className="bg-bg-secondary rounded-lg p-4 border border-border-subtle">
            <h3 className="text-sm font-semibold text-text-primary mb-3 flex items-center gap-2">
              <span className="w-1.5 h-1.5 rounded-full bg-accent"></span>
              Search
            </h3>
            <div className="space-y-2">
              <ShortcutRow keys={["up", "down"]} description="Navigate results" platform={platform} />
              <ShortcutRow keys={["enter"]} description="Select result" platform={platform} />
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
  platform: 'mac' | 'windows' | 'linux';
}

function ShortcutRow({ keys, description, platform }: ShortcutRowProps) {
  const formattedKeys = formatShortcut(keys, platform);

  return (
    <div className="flex items-center justify-between text-sm">
      <span className="text-text-secondary">{description}</span>
      <div className="flex items-center gap-1">
        {formattedKeys.map((key, i) => (
          <span key={i} className="flex items-center gap-1">
            <kbd className="px-2 py-1 bg-bg-tertiary text-text-primary rounded border border-border-subtle font-mono text-xs">
              {key}
            </kbd>
            {i < formattedKeys.length - 1 && <span className="text-text-tertiary">+</span>}
          </span>
        ))}
      </div>
    </div>
  );
}
