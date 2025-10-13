import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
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

    // Listen for category updates
    const categoryUpdateUnlisten = listen("categories-updated", () => {
      console.log("TaskForm: categories-updated event received");
      loadCategories();
    });

    return () => {
      categoryUpdateUnlisten.then((fn) => fn());
    };
  }, []);

  // Handle ESC key press, Ctrl+Enter for submit, and 1/2/3 for priority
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

      // Ctrl+Enter or Cmd+Enter to submit the form
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation(); // Prevent Enter from propagating to parent components
        if (title.trim() && !loading) {
          handleSubmit(e as any);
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
              <div className="relative">
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="input pr-10 appearance-none cursor-pointer"
                  style={{
                    backgroundImage: 'none'
                  }}
                >
                  <option value="">None</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.name}>
                      {cat.name.charAt(0).toUpperCase() + cat.name.slice(1)}
                    </option>
                  ))}
                </select>
                <div className="absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none">
                  <svg className="w-4 h-4 text-text-tertiary" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                    <path d="M19 9l-7 7-7-7"></path>
                  </svg>
                </div>
              </div>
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
            <div>
              <label className="block text-sm font-medium text-text-secondary mb-2">
                Reminder
              </label>
              <ReminderInput
                value={reminderAt}
                onChange={setReminderAt}
              />
            </div>

            {/* Priority */}
            <div>
              <label className="block text-sm font-medium text-text-secondary mb-2">
                Priority
              </label>
              <div className="relative">
                <select
                  value={priority}
                  onChange={(e) => setPriority(Number(e.target.value))}
                  className="input pr-10 appearance-none cursor-pointer"
                  style={{
                    backgroundImage: 'none'
                  }}
                >
                  <option value={1}>🟢 Low</option>
                  <option value={2}>🟡 Medium</option>
                  <option value={3}>🔴 High</option>
                </select>
                <div className="absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none">
                  <svg className="w-4 h-4 text-text-tertiary" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                    <path d="M19 9l-7 7-7-7"></path>
                  </svg>
                </div>
              </div>
            </div>

            {/* Status (only when editing) */}
            {isEditing && (
              <div>
                <label className="block text-sm font-medium text-text-secondary mb-2">
                  Status
                </label>
                <div className="relative">
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                    className="input pr-10 appearance-none cursor-pointer"
                    style={{
                      backgroundImage: 'none'
                    }}
                  >
                    <option value="pending">Pending</option>
                    <option value="done">Done</option>
                    <option value="archived">Archived</option>
                  </select>
                  <div className="absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none">
                    <svg className="w-4 h-4 text-text-tertiary" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                      <path d="M19 9l-7 7-7-7"></path>
                    </svg>
                  </div>
                </div>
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
