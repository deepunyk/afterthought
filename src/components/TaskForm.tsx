import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import ReminderInput from "./ReminderInput";
import DateTimePicker from "./DateTimePicker";
import { parseAppDate } from "../utils/dateUtils";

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
  color: string;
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

    // Listen for category updates
    const categoryUpdateUnlisten = listen("categories-updated", () => {
      console.log("TaskForm: categories-updated event received");
      loadCategories();
    });

    return () => {
      categoryUpdateUnlisten.then((fn) => fn());
    };
  }, []);

  // Handle ESC key press, Enter for submit, and 1/2/3 for priority
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        // Check if a date picker is open or we're focused on a date picker input
        const datePickerOpen = document.querySelector('.react-datepicker-popper');
        const datePickerInput = (e.target as HTMLElement)?.closest('.react-datepicker-wrapper');

        if (datePickerOpen || datePickerInput) {
          // Let the date picker handle ESC and don't close the modal
          e.stopPropagation();
          return;
        }
        e.preventDefault();
        e.stopPropagation(); // Prevent ESC from propagating to parent components
        onClose();
      }

      // Enter to submit the form (Shift+Enter for new lines in textarea)
      if (e.key === "Enter" && !e.shiftKey) {
        // Only submit if not in a textarea
        const target = e.target as HTMLElement;
        if (target?.tagName !== 'TEXTAREA') {
          e.preventDefault();
          e.stopPropagation(); // Prevent Enter from propagating to parent components
          if (title.trim() && !loading) {
            handleSubmit(e as any);
          }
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
          // Always send reminder value to ensure it gets updated properly
          reminderAt: reminderAt,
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
      className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4 animate-fade-in"
      onClick={onClose}
    >
      <div
        className="bg-bg-elevated border border-border-subtle rounded-2xl shadow-modal max-w-xl w-full max-h-[85vh] overflow-hidden flex flex-col animate-scale-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Minimal Header */}
        <div className="px-6 pt-5 pb-3 flex items-center justify-between">
          <h2 className="text-sm font-medium text-text-tertiary uppercase tracking-wide">
            {isEditing ? "Edit Task" : "New Task"}
          </h2>
          <button
            onClick={onClose}
            className="text-text-tertiary hover:text-text-primary transition-colors p-1 hover:bg-bg-tertiary rounded-lg"
            title="Close (Esc)"
          >
            <svg className="w-5 h-5" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
              <path d="M6 18L18 6M6 6l12 12"></path>
            </svg>
          </button>
        </div>

        {/* Content (scrollable) */}
        <div className="flex-1 overflow-y-auto px-6 pb-4">
          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Title - Prominent */}
            <div>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-0 py-2 bg-transparent border-none text-2xl font-semibold text-text-primary placeholder:text-text-tertiary focus:outline-none focus:ring-0"
                placeholder="Task title..."
                required
                autoFocus
              />
            </div>

            {/* Description */}
            <div>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3 py-2.5 bg-bg-primary border border-border rounded-lg text-sm text-text-primary placeholder:text-text-placeholder focus:outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 transition-all resize-none"
                placeholder="Add description (optional)"
                rows={3}
              />
            </div>

            {/* Priority - Inline Buttons */}
            <div>
              <label className="block text-xs font-medium text-text-tertiary uppercase tracking-wide mb-2.5">
                Priority
              </label>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setPriority(1)}
                  className={`flex-1 px-4 py-2.5 rounded-lg border-2 transition-all font-medium text-sm ${
                    priority === 1
                      ? "border-priority-low bg-priority-low/10 text-priority-low"
                      : "border-border hover:border-border-emphasis text-text-secondary hover:text-text-primary"
                  }`}
                >
                  Low
                </button>
                <button
                  type="button"
                  onClick={() => setPriority(2)}
                  className={`flex-1 px-4 py-2.5 rounded-lg border-2 transition-all font-medium text-sm ${
                    priority === 2
                      ? "border-priority-medium bg-priority-medium/10 text-priority-medium"
                      : "border-border hover:border-border-emphasis text-text-secondary hover:text-text-primary"
                  }`}
                >
                  Medium
                </button>
                <button
                  type="button"
                  onClick={() => setPriority(3)}
                  className={`flex-1 px-4 py-2.5 rounded-lg border-2 transition-all font-medium text-sm ${
                    priority === 3
                      ? "border-priority-high bg-priority-high/10 text-priority-high"
                      : "border-border hover:border-border-emphasis text-text-secondary hover:text-text-primary"
                  }`}
                >
                  High
                </button>
              </div>
            </div>

            {/* Category - Tag Selection */}
            <div>
              <label className="block text-xs font-medium text-text-tertiary uppercase tracking-wide mb-2.5">
                Category
              </label>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setCategory("")}
                  className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-all ${
                    category === ""
                      ? "bg-accent text-white"
                      : "bg-bg-tertiary text-text-secondary hover:bg-bg-elevated hover:text-text-primary border border-border"
                  }`}
                >
                  None
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategory(cat.name)}
                    className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-all capitalize ${
                      category === cat.name
                        ? "text-white"
                        : "text-text-secondary hover:text-text-primary border border-border"
                    }`}
                    style={
                      category === cat.name
                        ? { backgroundColor: cat.color }
                        : { backgroundColor: "var(--bg-tertiary)" }
                    }
                  >
                    {cat.name}
                  </button>
                ))}
              </div>
            </div>

            {/* Due Date & Reminder - Compact Layout */}
            <div className="grid grid-cols-1 gap-4">
              <div>
                <label className="block text-xs font-medium text-text-tertiary uppercase tracking-wide mb-2.5">
                  Due Date
                </label>
                <DateTimePicker
                  selected={dueDate ? parseAppDate(dueDate) : null}
                  onChange={(date) => setDueDate(date ? date.toISOString() : "")}
                  placeholderText="Select date & time"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-text-tertiary uppercase tracking-wide mb-2.5">
                  Reminder
                </label>
                <ReminderInput
                  value={reminderAt}
                  onChange={setReminderAt}
                />
              </div>
            </div>

            {/* Status (only when editing) */}
            {isEditing && (
              <div>
                <label className="block text-xs font-medium text-text-tertiary uppercase tracking-wide mb-2.5">
                  Status
                </label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setStatus("pending")}
                    className={`flex-1 px-4 py-2.5 rounded-lg border-2 transition-all font-medium text-sm ${
                      status === "pending"
                        ? "border-warning bg-warning/10 text-warning"
                        : "border-border hover:border-border-emphasis text-text-secondary hover:text-text-primary"
                    }`}
                  >
                    Pending
                  </button>
                  <button
                    type="button"
                    onClick={() => setStatus("done")}
                    className={`flex-1 px-4 py-2.5 rounded-lg border-2 transition-all font-medium text-sm ${
                      status === "done"
                        ? "border-success bg-success/10 text-success"
                        : "border-border hover:border-border-emphasis text-text-secondary hover:text-text-primary"
                    }`}
                  >
                    Done
                  </button>
                  <button
                    type="button"
                    onClick={() => setStatus("archived")}
                    className={`flex-1 px-4 py-2.5 rounded-lg border-2 transition-all font-medium text-sm ${
                      status === "archived"
                        ? "border-text-tertiary bg-text-tertiary/10 text-text-tertiary"
                        : "border-border hover:border-border-emphasis text-text-secondary hover:text-text-primary"
                    }`}
                  >
                    Archived
                  </button>
                </div>
              </div>
            )}

            {/* Error Message */}
            {error && (
              <div className="p-3 bg-error-bg border border-error/20 rounded-lg animate-scale-in">
                <p className="text-sm text-error">{error}</p>
              </div>
            )}
          </form>
        </div>

        {/* Footer - Clean Actions */}
        <div className="border-t border-border-subtle px-6 py-4 flex justify-between items-center gap-3 bg-bg-secondary">
          <div className="text-xs text-text-tertiary flex items-center gap-2">
            <kbd className="px-1.5 py-1 bg-bg-tertiary rounded border border-border-subtle font-mono text-[10px]">
              Enter
            </kbd>
            <span>to save</span>
            <span className="text-border-emphasis">•</span>
            <kbd className="px-1.5 py-1 bg-bg-tertiary rounded border border-border-subtle font-mono text-[10px]">
              Esc
            </kbd>
            <span>to close</span>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-text-secondary hover:text-text-primary hover:bg-bg-tertiary rounded-lg transition-all"
              disabled={loading}
            >
              Cancel
            </button>
            <button
              onClick={handleSubmit}
              className="px-5 py-2 bg-accent hover:bg-accent-hover active:bg-accent-active text-white font-medium rounded-lg transition-all text-sm disabled:opacity-50 disabled:cursor-not-allowed"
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
