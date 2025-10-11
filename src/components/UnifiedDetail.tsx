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
  user_notes?: string | null;
}

interface Task {
  id: string;
  screenshot_id: string | null;
  title: string;
  description: string | null;
  category: string | null;
  due_date: string | null;
  status: string;
  completed_at: string | null;
  priority: number;
  ai_confidence: number | null;
  ai_extracted: boolean;
  created_at: string;
}

interface UnifiedDetailProps {
  screenshot?: Screenshot | null;
  task?: Task | null;
  tasks?: Task[];  // Tasks linked to screenshot
  onClose: () => void;
  onEdit?: (task: Task) => void;
}

export default function UnifiedDetail({ screenshot, task, tasks = [], onClose, onEdit }: UnifiedDetailProps) {
  const [relatedScreenshot, setRelatedScreenshot] = useState<Screenshot | null>(null);
  const [relatedTasks, setRelatedTasks] = useState<Task[]>(tasks);
  const [loading, setLoading] = useState(false);
  const [notes, setNotes] = useState<string>("");
  const [isEditingNotes, setIsEditingNotes] = useState(false);
  const [savingNotes, setSavingNotes] = useState(false);

  // If we have a task but no screenshot, try to load the related screenshot
  useEffect(() => {
    if (task && task.screenshot_id && !screenshot) {
      loadRelatedScreenshot(task.screenshot_id);
    }
  }, [task]);

  // If we have a screenshot, ensure we have all its tasks
  useEffect(() => {
    if (screenshot && tasks.length === 0) {
      loadRelatedTasks(screenshot.id);
    }
  }, [screenshot]);

  // Load screenshot notes
  useEffect(() => {
    const currentScreenshot = screenshot || relatedScreenshot;
    if (currentScreenshot) {
      setNotes(currentScreenshot.user_notes || "");
    }
  }, [screenshot, relatedScreenshot]);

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

  const loadRelatedScreenshot = async (screenshotId: string) => {
    setLoading(true);
    try {
      const screenshots = await invoke<Screenshot[]>("get_screenshots", {
        limit: 10000,
        offset: 0,
      });
      const found = screenshots.find((s) => s.id === screenshotId);
      setRelatedScreenshot(found || null);
    } catch (error) {
      console.error("Failed to load screenshot:", error);
    } finally {
      setLoading(false);
    }
  };

  const loadRelatedTasks = async (screenshotId: string) => {
    setLoading(true);
    try {
      const allTasks = await invoke<Task[]>("get_tasks", {
        status: null,
        limit: 10000,
        offset: 0,
      });
      const found = allTasks.filter((t) => t.screenshot_id === screenshotId);
      setRelatedTasks(found);
    } catch (error) {
      console.error("Failed to load tasks:", error);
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

  const saveNotes = async () => {
    const currentScreenshot = screenshot || relatedScreenshot;
    if (!currentScreenshot) return;

    setSavingNotes(true);
    try {
      await invoke("update_screenshot_notes", {
        screenshotId: currentScreenshot.id,
        notes,
      });
      setIsEditingNotes(false);
    } catch (error) {
      console.error("Failed to save notes:", error);
      alert(`Failed to save notes: ${error}`);
    } finally {
      setSavingNotes(false);
    }
  };

  // Simple markdown renderer (basic)
  const renderMarkdown = (text: string) => {
    // Replace **bold** with <strong>
    let html = text.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    // Replace *italic* with <em>
    html = html.replace(/\*(.+?)\*/g, '<em>$1</em>');
    // Replace line breaks with <br>
    html = html.replace(/\n/g, '<br>');
    // Replace [link](url) with <a>
    html = html.replace(/\[(.+?)\]\((.+?)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer" class="text-accent hover:underline">$1</a>');
    return html;
  };

  // Determine what to display
  const displayScreenshot = screenshot || relatedScreenshot;
  const displayTasks = relatedTasks.length > 0 ? relatedTasks : (task ? [task] : []);
  const primaryTask = task;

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
          <div className="flex-1 min-w-0">
            <h2 className="text-xl font-semibold text-text-primary truncate">
              {primaryTask ? primaryTask.title : displayScreenshot?.filename || "Details"}
            </h2>
            <p className="text-sm text-text-tertiary mt-1">
              {primaryTask
                ? new Date(primaryTask.created_at).toLocaleString()
                : displayScreenshot
                  ? new Date(displayScreenshot.taken_at).toLocaleString()
                  : ""}
            </p>
          </div>
          <div className="flex items-center gap-3">
            {(primaryTask?.category || displayScreenshot?.category) && (
              <span className={getCategoryBadgeColor(primaryTask?.category || displayScreenshot?.category || null)}>
                {primaryTask?.category || displayScreenshot?.category}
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
            {/* Screenshot Column */}
            {displayScreenshot && (
              <div>
                <h3 className="text-sm font-medium text-text-secondary mb-3">
                  Screenshot
                </h3>
                <div className="bg-bg-tertiary rounded-lg overflow-hidden border border-border-subtle">
                  <img
                    src={convertFileSrc(displayScreenshot.file_path)}
                    alt={displayScreenshot.filename}
                    className="w-full h-auto"
                    onError={(e) => {
                      e.currentTarget.style.display = "none";
                      e.currentTarget.parentElement!.innerHTML =
                        '<div class="flex items-center justify-center p-8 text-text-tertiary">Failed to load image</div>';
                    }}
                  />
                </div>

                {/* Extracted Text */}
                {displayScreenshot.extracted_text && (
                  <div className="mt-4">
                    <h4 className="text-sm font-medium text-text-secondary mb-2">
                      Extracted Text
                    </h4>
                    <div className="bg-bg-tertiary rounded-lg p-4 max-h-64 overflow-y-auto">
                      <p className="text-sm text-text-primary whitespace-pre-wrap">
                        {displayScreenshot.extracted_text}
                      </p>
                    </div>
                  </div>
                )}

                {/* User Notes */}
                <div className="mt-4">
                  <div className="flex items-center justify-between mb-2">
                    <h4 className="text-sm font-medium text-text-secondary">
                      Notes
                    </h4>
                    {!isEditingNotes ? (
                      <button
                        onClick={() => setIsEditingNotes(true)}
                        className="text-xs text-accent hover:text-accent-hover transition-colors"
                      >
                        {notes ? "Edit" : "Add Notes"}
                      </button>
                    ) : (
                      <div className="flex gap-2">
                        <button
                          onClick={() => {
                            setNotes(displayScreenshot.user_notes || "");
                            setIsEditingNotes(false);
                          }}
                          className="text-xs text-text-tertiary hover:text-text-secondary transition-colors"
                        >
                          Cancel
                        </button>
                        <button
                          onClick={saveNotes}
                          disabled={savingNotes}
                          className="text-xs text-accent hover:text-accent-hover transition-colors disabled:opacity-50"
                        >
                          {savingNotes ? "Saving..." : "Save"}
                        </button>
                      </div>
                    )}
                  </div>
                  {isEditingNotes ? (
                    <div className="space-y-2">
                      <textarea
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Add your notes here... (supports **bold**, *italic*, [links](url))"
                        className="w-full px-3 py-2 bg-bg-primary border border-border rounded-lg text-text-primary placeholder:text-text-placeholder focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 transition-all duration-150 resize-none"
                        rows={6}
                      />
                      <p className="text-xs text-text-tertiary">
                        Markdown supported: **bold**, *italic*, [link](url)
                      </p>
                    </div>
                  ) : notes ? (
                    <div
                      className="bg-bg-tertiary rounded-lg p-4 text-sm text-text-primary"
                      dangerouslySetInnerHTML={{ __html: renderMarkdown(notes) }}
                    />
                  ) : (
                    <div className="bg-bg-tertiary rounded-lg p-4 text-sm text-text-tertiary italic">
                      No notes yet. Click "Add Notes" to get started.
                    </div>
                  )}
                </div>

                {/* Screenshot Metadata */}
                <div className="mt-4">
                  <h4 className="text-sm font-medium text-text-secondary mb-2">
                    Screenshot Info
                  </h4>
                  <div className="bg-bg-tertiary rounded-lg p-3 space-y-1 text-xs">
                    <div className="flex justify-between">
                      <span className="text-text-tertiary">Status:</span>
                      <span className="text-text-primary font-medium">
                        {displayScreenshot.status}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-text-tertiary">File:</span>
                      <span className="text-text-primary font-mono text-[10px] truncate max-w-xs">
                        {displayScreenshot.filename}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Tasks Column */}
            <div>
              {primaryTask && (
                <>
                  <h3 className="text-sm font-medium text-text-secondary mb-3">
                    Task Details
                  </h3>
                  <div className="space-y-3">
                    {primaryTask.description && (
                      <div>
                        <span className="text-xs text-text-tertiary">Description</span>
                        <p className="text-sm text-text-primary mt-1">{primaryTask.description}</p>
                      </div>
                    )}

                    <div className="flex flex-wrap gap-4">
                      {primaryTask.priority > 0 && (
                        <div>
                          <span className="text-xs text-text-tertiary block mb-1">Priority</span>
                          <span
                            className={`px-2 py-0.5 text-xs rounded font-medium ${
                              getPriorityBadge(primaryTask.priority).className
                            }`}
                          >
                            {getPriorityBadge(primaryTask.priority).text}
                          </span>
                        </div>
                      )}

                      <div>
                        <span className="text-xs text-text-tertiary block mb-1">Status</span>
                        <span
                          className={`px-2 py-0.5 text-xs rounded font-medium ${
                            primaryTask.status === "done" ? "badge-success" : "badge-warning"
                          }`}
                        >
                          {primaryTask.status}
                        </span>
                      </div>

                      {primaryTask.ai_extracted && primaryTask.ai_confidence && (
                        <div>
                          <span className="text-xs text-text-tertiary block mb-1">AI Confidence</span>
                          <span className="text-sm text-text-primary">
                            {(primaryTask.ai_confidence * 100).toFixed(0)}%
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </>
              )}

              {/* Related Tasks (when viewing a screenshot) */}
              {!primaryTask && displayTasks.length > 0 && (
                <>
                  <h3 className="text-sm font-medium text-text-secondary mb-3">
                    Related Tasks ({displayTasks.length})
                  </h3>
                  <div className="space-y-2">
                    {displayTasks.map((t) => (
                      <div
                        key={t.id}
                        className="bg-bg-tertiary rounded-lg p-3 border border-border-subtle"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex-1">
                            <p className="text-sm font-medium text-text-primary">
                              {t.title}
                            </p>
                            {t.description && (
                              <p className="text-xs text-text-secondary mt-1">
                                {t.description}
                              </p>
                            )}
                          </div>
                          {t.priority > 0 && (
                            <span
                              className={`px-2 py-0.5 text-xs rounded flex-shrink-0 font-medium ${
                                getPriorityBadge(t.priority).className
                              }`}
                            >
                              {getPriorityBadge(t.priority).text}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 mt-2">
                          <span
                            className={`px-2 py-0.5 text-xs rounded font-medium ${
                              t.status === "done"
                                ? "badge-success"
                                : "badge-warning"
                            }`}
                          >
                            {t.status}
                          </span>
                          {t.ai_confidence && (
                            <span className="text-xs text-text-tertiary">
                              {(t.ai_confidence * 100).toFixed(0)}% confidence
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}

              {loading && (
                <div className="text-center text-text-tertiary text-sm">Loading...</div>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="border-t border-border-subtle px-6 py-4 flex justify-end gap-3">
          {primaryTask && onEdit && (
            <button
              onClick={() => {
                onEdit(primaryTask);
                onClose();
              }}
              className="btn-primary"
            >
              Edit Task
            </button>
          )}
          <button onClick={onClose} className="btn-secondary">
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
