import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import ReminderInput from "./ReminderInput";
import DateTimePicker from "./DateTimePicker";

interface Task {
  id: string;
  screenshot_id: string | null;
  title: string;
  description: string | null;
  category: string | null;
  due_date: string | null;
  reminder_at: string | null;
  reminder_sent: boolean;
  status: string;
  completed_at: string | null;
  priority: number;
  ai_confidence: number | null;
  ai_extracted: boolean;
  created_at: string;
}

interface CustomCategory {
  id: number;
  name: string;
  prompt: string;
  creates_tasks: boolean;
  created_at: string;
  updated_at: string;
}

interface TaskFormProps {
  task?: Task | null; // If editing, pass the task
  screenshotId?: string | null; // If creating from a screenshot
  onClose: () => void;
  onSuccess?: () => void;
}

export default function TaskForm({ task, screenshotId, onClose, onSuccess }: TaskFormProps) {
  const [title, setTitle] = useState(task?.title || "");
  const [description, setDescription] = useState(task?.description || "");
  const [category, setCategory] = useState(task?.category || "");
  const [dueDate, setDueDate] = useState(task?.due_date || "");
  const [reminderAt, setReminderAt] = useState<string | null>(task?.reminder_at || null);
  const [priority, setPriority] = useState(task?.priority || 1); // Default to Low priority
  const [status, setStatus] = useState(task?.status || "pending");
  const [categories, setCategories] = useState<CustomCategory[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isEditing = !!task;

  useEffect(() => {
    loadCategories();
  }, []);

  // Handle ESC key press, Ctrl+Enter for submit, and 1/2/3 for priority
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't trigger shortcuts if user is typing in a textarea/input (except for Ctrl+Enter)
      const isTyping = (e.target as HTMLElement)?.tagName === 'TEXTAREA' ||
                       ((e.target as HTMLElement)?.tagName === 'INPUT' &&
                        (e.target as HTMLInputElement)?.type !== 'button' &&
                        (e.target as HTMLInputElement)?.type !== 'submit');

      if (e.key === "Escape") {
        onClose();
      }

      // Ctrl+Enter or Cmd+Enter to submit the form
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        if (title.trim() && !loading) {
          handleSubmit(e as any);
        }
      }

      // 1, 2, 3 for priority selection (only when not typing in input fields)
      if (!isTyping && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.key === "1") {
          e.preventDefault();
          setPriority(1);
        } else if (e.key === "2") {
          e.preventDefault();
          setPriority(2);
        } else if (e.key === "3") {
          e.preventDefault();
          setPriority(3);
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, title, loading]);

  const loadCategories = async () => {
    try {
      const result = await invoke<CustomCategory[]>("get_custom_categories");
      setCategories(result);
    } catch (error) {
      console.error("Failed to load categories:", error);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      if (isEditing && task) {
        // Update existing task
        await invoke("update_task", {
          taskId: task.id,
          title: title !== task.title ? title : null,
          description: description !== task.description ? (description || null) : null,
          category: category !== task.category ? (category || null) : null,
          dueDate: dueDate !== task.due_date ? (dueDate || null) : null,
          priority: priority !== task.priority ? priority : null,
          status: status !== task.status ? status : null,
          reminderAt: reminderAt !== task.reminder_at ? reminderAt : undefined,
        });
      } else {
        // Create new task
        await invoke("create_task", {
          screenshotId: screenshotId || null,
          title,
          description: description || null,
          category: category || null,
          dueDate: dueDate || null,
          priority,
          reminderAt: reminderAt,
        });
      }

      if (onSuccess) {
        onSuccess();
      }
      onClose();
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  };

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
        <div className="border-b border-border-subtle px-6 py-4 flex items-center justify-between">
          <h2 className="text-xl font-semibold text-text-primary">
            {isEditing ? "Edit Task" : "Create New Task"}
          </h2>
          <button
            onClick={onClose}
            className="text-text-tertiary hover:text-text-primary text-2xl leading-none transition-colors"
          >
            ×
          </button>
        </div>

        {/* Content (scrollable) */}
        <div className="flex-1 overflow-y-auto p-6">
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Title */}
            <div>
              <label className="block text-sm font-medium text-text-secondary mb-2">
                Title <span className="text-error">*</span>
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="input"
                placeholder="Enter task title"
                required
                autoFocus
              />
            </div>

            {/* Description */}
            <div>
              <label className="block text-sm font-medium text-text-secondary mb-2">
                Description
              </label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="input resize-none"
                placeholder="Enter task description (optional)"
                rows={3}
              />
            </div>

            {/* Category */}
            <div>
              <label className="block text-sm font-medium text-text-secondary mb-2">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="input pr-8"
              >
                <option value="">None</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.name}>
                    {cat.name.charAt(0).toUpperCase() + cat.name.slice(1)}
                  </option>
                ))}
              </select>
            </div>

            {/* Due Date */}
            <div>
              <label className="block text-sm font-medium text-text-secondary mb-2">
                Due Date
              </label>
              <DateTimePicker
                selected={dueDate ? new Date(dueDate) : null}
                onChange={(date) => setDueDate(date ? date.toISOString() : "")}
                placeholderText="Select due date and time"
              />
            </div>

            {/* Reminder */}
            <ReminderInput
              value={reminderAt}
              onChange={setReminderAt}
            />

            {/* Priority */}
            <div>
              <label className="block text-sm font-medium text-text-secondary mb-2">
                Priority
              </label>
              <div className="inline-flex rounded-lg border border-border overflow-hidden w-full">
                {[
                  { value: 1, label: "Low", color: "text-priority-low", bgActive: "bg-priority-low/10 border-priority-low" },
                  { value: 2, label: "Medium", color: "text-priority-medium", bgActive: "bg-priority-medium/10 border-priority-medium" },
                  { value: 3, label: "High", color: "text-priority-high", bgActive: "bg-priority-high/10 border-priority-high" },
                ].map((p) => (
                  <button
                    key={p.value}
                    type="button"
                    onClick={() => setPriority(p.value)}
                    className={`flex-1 px-4 py-2 text-sm font-medium transition-all border-r last:border-r-0 border-border relative group ${
                      priority === p.value
                        ? `${p.bgActive} ${p.color} border-l border-r`
                        : "bg-bg-primary text-text-secondary hover:bg-bg-tertiary hover:text-text-primary"
                    }`}
                  >
                    <span className="flex items-center justify-center gap-2">
                      {p.label}
                      <kbd className="text-xs opacity-50 group-hover:opacity-100 transition-opacity">
                        {p.value}
                      </kbd>
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Status (only when editing) */}
            {isEditing && (
              <div>
                <label className="block text-sm font-medium text-text-secondary mb-2">
                  Status
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className="input pr-8"
                >
                  <option value="pending">Pending</option>
                  <option value="done">Done</option>
                  <option value="archived">Archived</option>
                </select>
              </div>
            )}

            {/* Error Message */}
            {error && (
              <div className="p-3 bg-error-bg border border-error/20 rounded-lg">
                <p className="text-sm text-error">{error}</p>
              </div>
            )}
          </form>
        </div>

        {/* Footer */}
        <div className="border-t border-border-subtle px-6 py-4 flex justify-between items-center gap-3">
          <span className="text-xs text-text-tertiary">
            <kbd className="px-2 py-1 bg-bg-tertiary rounded border border-border-subtle font-mono text-xs">
              Ctrl
            </kbd>{" "}
            +{" "}
            <kbd className="px-2 py-1 bg-bg-tertiary rounded border border-border-subtle font-mono text-xs">
              Enter
            </kbd>{" "}
            to save
          </span>
          <div className="flex gap-3">
            <button onClick={onClose} className="btn-secondary" disabled={loading}>
              Cancel
            </button>
            <button
              onClick={handleSubmit}
              className="btn-primary"
              disabled={loading || !title.trim()}
            >
              {loading ? "Saving..." : isEditing ? "Save Changes" : "Create Task"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
