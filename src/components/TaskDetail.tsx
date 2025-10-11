import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";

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
  screenshot_id: string | null;
  title: string;
  description: string | null;
  category: string | null;
  status: string;
  priority: number;
  ai_confidence: number | null;
  ai_extracted: boolean;
  created_at: string;
}

interface TaskDetailProps {
  task: Task;
  onClose: () => void;
}

export default function TaskDetail({ task, onClose }: TaskDetailProps) {
  const [screenshot, setScreenshot] = useState<Screenshot | null>(null);
  const [loading, setLoading] = useState(false);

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

  useEffect(() => {
    if (task.screenshot_id) {
      loadScreenshot();
    }
  }, [task.screenshot_id]);

  const loadScreenshot = async () => {
    if (!task.screenshot_id) return;

    setLoading(true);
    try {
      const screenshots = await invoke<Screenshot[]>("get_screenshots", {
        limit: 1000,
        offset: 0,
      });
      const found = screenshots.find((s) => s.id === task.screenshot_id);
      setScreenshot(found || null);
    } catch (error) {
      console.error("Failed to load screenshot:", error);
    } finally {
      setLoading(false);
    }
  };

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
        className="bg-bg-elevated border border-border-emphasis rounded-2xl shadow-modal max-w-4xl w-full max-h-[90vh] overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="border-b border-border-subtle px-6 py-4 flex items-center justify-between">
          <div className="flex-1 min-w-0">
            <h2 className="text-xl font-semibold text-text-primary truncate">
              {task.title}
            </h2>
            <p className="text-sm text-text-tertiary mt-1">
              {new Date(task.created_at).toLocaleString()}
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-text-tertiary hover:text-text-primary text-2xl leading-none transition-colors ml-4"
          >
            ×
          </button>
        </div>

        {/* Content (scrollable) */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Task Details */}
          <div>
            <h3 className="text-sm font-medium text-text-secondary mb-3">
              Task Details
            </h3>
            <div className="space-y-3">
              {task.description && (
                <div>
                  <span className="text-xs text-text-tertiary">Description</span>
                  <p className="text-sm text-text-primary mt-1">{task.description}</p>
                </div>
              )}

              <div className="flex flex-wrap gap-4">
                {task.category && (
                  <div>
                    <span className="text-xs text-text-tertiary block mb-1">Category</span>
                    <span className={getCategoryBadgeColor(task.category)}>
                      {task.category}
                    </span>
                  </div>
                )}

                {task.priority > 0 && (
                  <div>
                    <span className="text-xs text-text-tertiary block mb-1">Priority</span>
                    <span
                      className={`px-2 py-0.5 text-xs rounded font-medium ${
                        getPriorityBadge(task.priority).className
                      }`}
                    >
                      {getPriorityBadge(task.priority).text}
                    </span>
                  </div>
                )}

                <div>
                  <span className="text-xs text-text-tertiary block mb-1">Status</span>
                  <span
                    className={`px-2 py-0.5 text-xs rounded font-medium ${
                      task.status === "done" ? "badge-success" : "badge-warning"
                    }`}
                  >
                    {task.status}
                  </span>
                </div>

                {task.ai_extracted && task.ai_confidence && (
                  <div>
                    <span className="text-xs text-text-tertiary block mb-1">AI Confidence</span>
                    <span className="text-sm text-text-primary">
                      {(task.ai_confidence * 100).toFixed(0)}%
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Related Screenshot */}
          {screenshot && (
            <div>
              <h3 className="text-sm font-medium text-text-secondary mb-3">
                Related Screenshot
              </h3>
              <div className="border border-border-subtle rounded-lg overflow-hidden bg-bg-tertiary">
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
              <p className="text-xs text-text-tertiary mt-2">{screenshot.filename}</p>
            </div>
          )}

          {loading && (
            <div className="text-center text-text-tertiary text-sm">Loading screenshot...</div>
          )}

          {!screenshot && !loading && task.screenshot_id && (
            <div className="text-center text-text-tertiary text-sm">Screenshot not found</div>
          )}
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
