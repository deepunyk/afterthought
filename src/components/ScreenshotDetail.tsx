import { convertFileSrc } from "@tauri-apps/api/core";
import { useEffect } from "react";

interface Screenshot {
  id: string;
  filename: string;
  file_path: string;
  taken_at: string;
  status: string;
  extracted_text: string | null;
  category: string | null;
}

interface Task {
  id: string;
  title: string;
  description: string | null;
  status: string;
  priority: number;
  ai_confidence: number | null;
}

interface ScreenshotDetailProps {
  screenshot: Screenshot;
  tasks: Task[];
  onClose: () => void;
}

export default function ScreenshotDetail({
  screenshot,
  tasks,
  onClose,
}: ScreenshotDetailProps) {
  // Handle ESC key press
  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [onClose]);
  const getCategoryBadgeColor = (category: string | null) => {
    const colors: Record<string, string> = {
      work: "badge-work",
      personal: "badge-personal",
      reference: "badge-reference",
      idea: "badge-idea",
      other: "badge-other",
    };
    return colors[category || "other"] || colors.other;
  };

  const getPriorityBadge = (priority: number) => {
    const badges = {
      0: { text: "None", className: "bg-priority-none/10 text-priority-none" },
      1: { text: "Low", className: "bg-priority-low/10 text-priority-low" },
      2: { text: "Med", className: "bg-priority-medium/10 text-priority-medium" },
      3: { text: "High", className: "bg-priority-high/10 text-priority-high" },
    };
    return badges[priority as keyof typeof badges] || badges[0];
  };

  return (
    <div
      className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4"
      onClick={onClose}
    >
      <div
        className="bg-bg-elevated border border-border-emphasis rounded-2xl shadow-modal max-w-6xl w-full max-h-[90vh] overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="border-b border-border-subtle px-6 py-4 flex items-center justify-between">
          <div>
            <h2 className="text-xl font-semibold text-text-primary">
              {screenshot.filename}
            </h2>
            <p className="text-sm text-text-tertiary mt-1">
              {new Date(screenshot.taken_at).toLocaleString()}
            </p>
          </div>
          <div className="flex items-center gap-3">
            {screenshot.category && (
              <span className={getCategoryBadgeColor(screenshot.category)}>
                {screenshot.category}
              </span>
            )}
            <button
              onClick={onClose}
              className="text-text-tertiary hover:text-text-primary text-2xl leading-none transition-colors"
            >
              ×
            </button>
          </div>
        </div>

        {/* Content (scrollable) */}
        <div className="flex-1 overflow-y-auto">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 p-6">
            {/* Image Column */}
            <div>
              <div className="bg-bg-tertiary rounded-lg overflow-hidden border border-border-subtle">
                <img
                  src={convertFileSrc(screenshot.file_path)}
                  alt={screenshot.filename}
                  className="w-full h-auto"
                  onError={(e) => {
                    e.currentTarget.style.display = "none";
                    e.currentTarget.parentElement!.innerHTML =
                      '<div class="flex items-center justify-center p-8 text-text-tertiary">Failed to load image</div>';
                  }}
                />
              </div>
            </div>

            {/* Details Column */}
            <div className="space-y-6">
              {/* Extracted Text */}
              {screenshot.extracted_text && (
                <div>
                  <h3 className="text-sm font-medium text-text-secondary mb-2">
                    Extracted Text
                  </h3>
                  <div className="bg-bg-tertiary rounded-lg p-4 max-h-64 overflow-y-auto">
                    <p className="text-sm text-text-primary whitespace-pre-wrap">
                      {screenshot.extracted_text}
                    </p>
                  </div>
                </div>
              )}

              {/* Linked Tasks */}
              {tasks.length > 0 && (
                <div>
                  <h3 className="text-sm font-medium text-text-secondary mb-2">
                    Linked Tasks ({tasks.length})
                  </h3>
                  <div className="space-y-2">
                    {tasks.map((task) => (
                      <div
                        key={task.id}
                        className="bg-bg-tertiary rounded-lg p-3 border border-border-subtle"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex-1">
                            <p className="text-sm font-medium text-text-primary">
                              {task.title}
                            </p>
                            {task.description && (
                              <p className="text-xs text-text-secondary mt-1">
                                {task.description}
                              </p>
                            )}
                          </div>
                          {task.priority > 0 && (
                            <span
                              className={`px-2 py-0.5 text-xs rounded flex-shrink-0 font-medium ${
                                getPriorityBadge(task.priority).className
                              }`}
                            >
                              {getPriorityBadge(task.priority).text}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 mt-2">
                          <span
                            className={`px-2 py-0.5 text-xs rounded font-medium ${
                              task.status === "done"
                                ? "badge-success"
                                : "badge-warning"
                            }`}
                          >
                            {task.status}
                          </span>
                          {task.ai_confidence && (
                            <span className="text-xs text-text-tertiary">
                              {(task.ai_confidence * 100).toFixed(0)}% confidence
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Metadata */}
              <div>
                <h3 className="text-sm font-medium text-text-secondary mb-2">
                  Metadata
                </h3>
                <div className="bg-bg-tertiary rounded-lg p-3 space-y-1 text-xs">
                  <div className="flex justify-between">
                    <span className="text-text-tertiary">Status:</span>
                    <span className="text-text-primary font-medium">
                      {screenshot.status}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-text-tertiary">File Path:</span>
                    <span className="text-text-primary font-mono text-[10px] truncate max-w-xs">
                      {screenshot.file_path}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="border-t border-border-subtle px-6 py-4 flex justify-end">
          <button onClick={onClose} className="btn-secondary">
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
