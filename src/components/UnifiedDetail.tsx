import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useState } from "react";
import ReminderInput from "./ReminderInput";
import DateTimePicker from "./DateTimePicker";
import { renderMarkdownWithLinks, linkifyText } from "../utils/linkify";
import { open } from "@tauri-apps/plugin-shell";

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
  reminder_at: string | null;
  reminder_sent: boolean;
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
  onNext?: () => void;
  onPrev?: () => void;
  hasNext?: boolean;
  hasPrev?: boolean;
  onTaskClick?: (task: Task) => void;  // Callback to open task detail
}

export default function UnifiedDetail({ screenshot, task, tasks, onClose, onNext, onPrev, hasNext = false, hasPrev = false, onTaskClick }: UnifiedDetailProps) {
  const [relatedScreenshot, setRelatedScreenshot] = useState<Screenshot | null>(null);
  const [relatedTasks, setRelatedTasks] = useState<Task[]>(tasks || []);
  const [loading, setLoading] = useState(false);
  const [notes, setNotes] = useState<string>("");
  const [isEditingNotes, setIsEditingNotes] = useState(false);
  const [savingNotes, setSavingNotes] = useState(false);

  // Task editing state
  const [isEditingTask, setIsEditingTask] = useState(false);
  const [editedTitle, setEditedTitle] = useState("");
  const [editedDescription, setEditedDescription] = useState("");
  const [editedCategory, setEditedCategory] = useState("");
  const [editedDueDate, setEditedDueDate] = useState<string | null>(null);
  const [editedReminderAt, setEditedReminderAt] = useState<string | null>(null);
  const [editedPriority, setEditedPriority] = useState(1);
  const [editedStatus, setEditedStatus] = useState("pending");
  const [categories, setCategories] = useState<any[]>([]);
  const [savingTask, setSavingTask] = useState(false);
  const [expandedScreenshot, setExpandedScreenshot] = useState(false);
  const [justSaved, setJustSaved] = useState(false);

  // If we have a task but no screenshot, try to load the related screenshot
  useEffect(() => {
    if (task && task.screenshot_id && !screenshot) {
      loadRelatedScreenshot(task.screenshot_id);
    }
  }, [task]);

  // If we have a screenshot and no tasks prop was provided, load them
  useEffect(() => {
    // Only load tasks if screenshot is provided WITHOUT explicit tasks prop
    if (screenshot && tasks === undefined) {
      loadRelatedTasks(screenshot.id);
    }
    // Update relatedTasks when tasks prop is explicitly provided
    if (tasks !== undefined) {
      setRelatedTasks(tasks);
    }
  }, [screenshot, tasks]);

  // Load screenshot notes
  useEffect(() => {
    const currentScreenshot = screenshot || relatedScreenshot;
    if (currentScreenshot) {
      setNotes(currentScreenshot.user_notes || "");
    }
  }, [screenshot, relatedScreenshot]);

  // Load categories for task editing
  useEffect(() => {
    loadCategories();

    // Listen for category updates
    const categoryUpdateUnlisten = listen("categories-updated", () => {
      console.log("UnifiedDetail: categories-updated event received");
      loadCategories();
    });

    // Listen for task updates to refresh the current task if it was updated elsewhere
    const taskUpdateUnlisten = listen("task-updated", async () => {
      console.log("UnifiedDetail: task-updated event received, justSaved:", justSaved);

      // Skip refresh if we just saved (to prevent overwriting local changes)
      if (justSaved) {
        console.log("Skipping refresh because we just saved");
        return;
      }

      // If we're viewing a task, refresh it from backend to get latest data
      // BUT: Don't update editing fields if user is currently editing to avoid interference
      if (task && !isEditingTask) {
        try {
          const allTasks = await invoke<Task[]>("get_tasks", {
            status: null,
            limit: 10000,
            offset: 0,
          });
          const updatedTask = allTasks.find((t) => t.id === task.id);

          if (updatedTask) {
            // Update local task fields to match backend
            Object.assign(task, updatedTask);

            // Update viewing fields (not editing fields - those should only update when user is not editing)
            setEditedTitle(updatedTask.title);
            setEditedDescription(updatedTask.description || "");
            setEditedCategory(updatedTask.category || "");
            setEditedDueDate(updatedTask.due_date || null);
            setEditedReminderAt(updatedTask.reminder_at || null);
            setEditedPriority(updatedTask.priority);
            setEditedStatus(updatedTask.status);
          }
        } catch (error) {
          console.error("Failed to refresh task:", error);
        }
      }
    });

    return () => {
      categoryUpdateUnlisten.then((fn) => fn());
      taskUpdateUnlisten.then((fn) => fn());
    };
  }, [task, isEditingTask, justSaved]);

  // Initialize task editing fields
  useEffect(() => {
    if (task) {
      setEditedTitle(task.title);
      setEditedDescription(task.description || "");
      setEditedCategory(task.category || "");
      setEditedDueDate(task.due_date || null);
      setEditedReminderAt(task.reminder_at || null);
      setEditedPriority(task.priority);
      setEditedStatus(task.status);
    }
  }, [task]);

  const loadCategories = async () => {
    try {
      const result = await invoke("get_custom_categories");
      setCategories(result as any[]);
    } catch (error) {
      console.error("Failed to load categories:", error);
    }
  };

  // Determine what to display (declare early for use in effects)
  const primaryTask = task;

  // Handle ESC key press and keyboard shortcuts
  useEffect(() => {
    const handleKeydown = (e: KeyboardEvent) => {
      // Don't handle shortcuts if user is typing in an input/textarea
      const isTyping = (e.target as HTMLElement)?.tagName === 'INPUT' ||
                       (e.target as HTMLElement)?.tagName === 'TEXTAREA' ||
                       (e.target as HTMLElement)?.tagName === 'SELECT';

      // ESC to close modal or cancel editing
      if (e.key === "Escape") {
        // Check if a date picker is open or we're focused on a date picker input
        const datePickerOpen = document.querySelector('.react-datepicker-popper');
        const datePickerInput = (e.target as HTMLElement)?.closest('.react-datepicker-wrapper');

        if (datePickerOpen || datePickerInput) {
          // Let the date picker handle ESC and don't exit edit mode
          e.stopPropagation();
          return;
        }

        if (expandedScreenshot) {
          setExpandedScreenshot(false);
          e.preventDefault();
        } else if (isEditingNotes) {
          const currentScreenshot = screenshot || relatedScreenshot;
          setNotes(currentScreenshot?.user_notes || "");
          setIsEditingNotes(false);
          e.preventDefault();
        } else if (isEditingTask) {
          cancelTaskEdit();
          e.preventDefault();
        } else {
          onClose();
        }
      }

      // Ctrl+Enter to save
      if (e.ctrlKey && e.key === "Enter") {
        if (isEditingNotes) {
          e.preventDefault();
          saveNotes();
        } else if (isEditingTask) {
          e.preventDefault();
          saveTask();
        }
      }

      // Arrow keys for navigation (only when not editing)
      if (!isTyping && !isEditingNotes && !isEditingTask) {
        if (e.key === "ArrowRight" && hasNext && onNext) {
          e.preventDefault();
          onNext();
        } else if (e.key === "ArrowLeft" && hasPrev && onPrev) {
          e.preventDefault();
          onPrev();
        }
      }

      // 'd' to mark task as done (only when viewing task and not editing)
      if (!isTyping && !isEditingNotes && !isEditingTask && e.key === "d" && primaryTask) {
        e.preventDefault();
        toggleTaskDone();
      }

      // 'e' to start editing task (only when viewing task and not already editing)
      if (!isTyping && !isEditingNotes && !isEditingTask && e.key === "e" && primaryTask) {
        e.preventDefault();
        setIsEditingTask(true);
      }
    };

    window.addEventListener("keydown", handleKeydown);
    return () => window.removeEventListener("keydown", handleKeydown);
  }, [onClose, isEditingNotes, isEditingTask, notes, editedTitle, editedDescription, editedCategory, editedDueDate, editedPriority, editedStatus, onNext, onPrev, hasNext, hasPrev, primaryTask, expandedScreenshot]);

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

  const getCategoryByName = (categoryName: string | null) => {
    if (!categoryName) return undefined;
    return categories.find(cat => cat.name === categoryName);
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

  const formatReminderDisplay = (isoString: string) => {
    const date = new Date(isoString);
    const now = new Date();
    const diffMs = date.getTime() - now.getTime();
    const diffHours = Math.round(diffMs / (1000 * 60 * 60));
    const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));

    const timeStr = date.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true
    });

    if (diffHours < 24) {
      if (diffHours <= 0) {
        return `Past due (${timeStr})`;
      }
      return `In ${diffHours}h (${timeStr})`;
    } else if (diffDays === 1) {
      return `Tomorrow at ${timeStr}`;
    } else if (diffDays < 7) {
      const dayName = date.toLocaleDateString('en-US', { weekday: 'long' });
      return `${dayName} at ${timeStr}`;
    } else {
      const dateStr = date.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined
      });
      return `${dateStr} at ${timeStr}`;
    }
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

      // Update local screenshot object to reflect changes immediately
      currentScreenshot.user_notes = notes;

      // If we're using relatedScreenshot, update that state too
      if (relatedScreenshot) {
        setRelatedScreenshot({ ...relatedScreenshot, user_notes: notes });
      }

      setIsEditingNotes(false);
    } catch (error) {
      console.error("Failed to save notes:", error);
      alert(`Failed to save notes: ${error}`);
    } finally {
      setSavingNotes(false);
    }
  };

  const saveTask = async () => {
    if (!task) return;

    setSavingTask(true);
    try {
      // Build the update object
      const updatePayload: any = {
        taskId: task.id,
        title: editedTitle !== task.title ? editedTitle : null,
        // Normalize null to empty string for comparison to avoid unnecessary updates
        description: editedDescription !== (task.description || "") ? (editedDescription || null) : null,
        category: editedCategory !== (task.category || "") ? (editedCategory || null) : null,
        priority: editedPriority !== task.priority ? editedPriority : null,
        status: editedStatus !== task.status ? editedStatus : null,
      };

      // Always include dueDate and reminderAt if they changed (Option<Option<T>> pattern)
      // This ensures proper handling of null values
      if (editedDueDate !== (task.due_date || null)) {
        updatePayload.dueDate = editedDueDate;
      }
      if (editedReminderAt !== (task.reminder_at || null)) {
        updatePayload.reminderAt = editedReminderAt;
      }

      console.log("Saving task with payload:", updatePayload);
      console.log("Current task reminder_at:", task.reminder_at);
      console.log("Edited reminder_at:", editedReminderAt);

      await invoke("update_task", updatePayload);

      // Update local task object to reflect changes immediately
      Object.assign(task, {
        title: editedTitle,
        description: editedDescription || null,
        category: editedCategory || null,
        due_date: editedDueDate,
        reminder_at: editedReminderAt,
        priority: editedPriority,
        status: editedStatus,
      });

      console.log("Task updated locally, new reminder_at:", task.reminder_at);

      // Set flag to prevent immediate refresh from backend
      setJustSaved(true);
      setIsEditingTask(false);

      // Clear the flag after a short delay to allow normal refreshes again
      setTimeout(() => {
        setJustSaved(false);
        console.log("justSaved flag cleared, normal refreshes enabled");
      }, 1000);
    } catch (error) {
      console.error("Failed to save task:", error);
      alert(`Failed to save task: ${error}`);
    } finally {
      setSavingTask(false);
    }
  };

  const cancelTaskEdit = () => {
    if (task) {
      setEditedTitle(task.title);
      setEditedDescription(task.description || "");
      setEditedCategory(task.category || "");
      setEditedDueDate(task.due_date || null);
      setEditedReminderAt(task.reminder_at || null);
      setEditedPriority(task.priority);
      setEditedStatus(task.status);
    }
    setIsEditingTask(false);
  };

  const toggleTaskDone = async () => {
    if (!task) return;

    const newStatus = task.status === "done" ? "pending" : "done";

    try {
      await invoke("update_task_status", {
        taskId: task.id,
        status: newStatus,
      });

      // Update local task object
      task.status = newStatus;
      setEditedStatus(newStatus);
    } catch (error) {
      console.error("Failed to toggle task status:", error);
      alert(`Failed to update task: ${error}`);
    }
  };

  // Handle clicks on linkified URLs
  useEffect(() => {
    const handleLinkClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      console.log("Click detected on:", target.tagName, target.className);

      if (target.tagName === "A" && target.classList.contains("linkified-url")) {
        e.preventDefault();
        e.stopPropagation();
        const url = target.getAttribute("data-url");
        console.log("Opening URL:", url);

        if (url) {
          open(url)
            .then(() => console.log("URL opened successfully"))
            .catch((err) => {
              console.error("Failed to open URL:", err);
              alert(`Failed to open URL: ${err}`);
            });
        }
      }
    };

    document.addEventListener("click", handleLinkClick, true); // Use capture phase
    return () => document.removeEventListener("click", handleLinkClick, true);
  }, []);

  // Determine what to display
  const displayScreenshot = screenshot || relatedScreenshot;
  const displayTasks = relatedTasks.length > 0 ? relatedTasks : (task ? [task] : []);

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
        <div className="border-b border-border-subtle px-6 py-4 flex items-center justify-between gap-4">
          {/* Left: Navigation Arrow */}
          <button
            onClick={onPrev}
            disabled={!hasPrev}
            className="p-2 text-text-secondary hover:text-text-primary hover:bg-bg-tertiary rounded-lg transition-all disabled:opacity-30 disabled:cursor-not-allowed flex-shrink-0"
            title="Previous (←)"
          >
            <svg className="w-5 h-5" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
              <path d="M15 19l-7-7 7-7"></path>
            </svg>
          </button>

          {/* Center: Title */}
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

          {/* Right: Actions */}
          <div className="flex items-center gap-3 flex-shrink-0">
            {(primaryTask?.category || displayScreenshot?.category) && (() => {
              const categoryName = primaryTask?.category || displayScreenshot?.category || null;
              const categoryObj = getCategoryByName(categoryName);
              const bgColor = categoryObj?.color || "#6b7280";
              return (
                <span
                  className="text-xs px-2 py-0.5 rounded capitalize font-medium"
                  style={{
                    backgroundColor: `${bgColor}20`,
                    color: bgColor,
                    border: `1px solid ${bgColor}40`
                  }}
                >
                  {categoryName}
                </span>
              );
            })()}
            {primaryTask && (
              <button
                onClick={toggleTaskDone}
                className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-all ${
                  primaryTask.status === "done"
                    ? "bg-success/10 text-success hover:bg-success/20"
                    : "bg-bg-tertiary text-text-secondary hover:bg-bg-elevated hover:text-text-primary"
                }`}
                title="Toggle done (press 'd')"
              >
                {primaryTask.status === "done" ? "✓ Done" : "Mark Done"}
              </button>
            )}
            <button
              onClick={onClose}
              className="text-text-tertiary hover:text-text-primary text-2xl leading-none transition-colors"
              title="Close (Esc)"
            >
              ×
            </button>
          </div>

          {/* Right: Navigation Arrow */}
          <button
            onClick={onNext}
            disabled={!hasNext}
            className="p-2 text-text-secondary hover:text-text-primary hover:bg-bg-tertiary rounded-lg transition-all disabled:opacity-30 disabled:cursor-not-allowed flex-shrink-0"
            title="Next (→)"
          >
            <svg className="w-5 h-5" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
              <path d="M9 5l7 7-7 7"></path>
            </svg>
          </button>
        </div>

        {/* Content (scrollable) */}
        <div className="flex-1 overflow-y-auto">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 p-6">
            {/* Screenshot Column */}
            {displayScreenshot && (
              <div>
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-medium text-text-secondary">
                    Screenshot
                  </h3>
                  <button
                    onClick={() => setExpandedScreenshot(true)}
                    className="text-xs text-accent hover:text-accent-hover transition-colors flex items-center gap-1"
                    title="View full size"
                  >
                    <svg className="w-4 h-4" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                      <path d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM10 7v6m3-3H7"></path>
                    </svg>
                    Expand
                  </button>
                </div>
                <div
                  className="bg-bg-tertiary rounded-lg overflow-hidden border border-border-subtle cursor-pointer hover:border-accent transition-colors"
                  onClick={() => setExpandedScreenshot(true)}
                  title="Click to expand"
                >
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

                {/* User Notes - Click to edit */}
                <div className="mt-4">
                  <h4 className="text-sm font-medium text-text-secondary mb-2">
                    Notes
                    {isEditingNotes && (
                      <span className="ml-2 text-xs text-text-tertiary font-normal">
                        (Ctrl+Enter to save, Esc to cancel)
                      </span>
                    )}
                  </h4>
                  {isEditingNotes ? (
                    <div className="space-y-2">
                      <textarea
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Add your notes... (supports **bold**, *italic*, [links](url))"
                        className="w-full px-3 py-2 bg-bg-primary border border-accent rounded-lg text-text-primary placeholder:text-text-placeholder focus:outline-none focus:ring-2 focus:ring-accent/20 transition-all duration-150 resize-none disabled:opacity-50"
                        rows={6}
                        autoFocus
                        disabled={savingNotes}
                      />
                      <p className="text-xs text-text-tertiary">
                        {savingNotes ? "Saving..." : "Markdown: **bold**, *italic*, [link](url)"}
                      </p>
                    </div>
                  ) : (
                    <div
                      onClick={(e) => {
                        // Don't enter edit mode if clicking on a link
                        if ((e.target as HTMLElement).tagName === "A") {
                          return;
                        }
                        setIsEditingNotes(true);
                      }}
                      className={`rounded-lg p-4 text-sm cursor-pointer transition-all border border-transparent ${
                        notes
                          ? "bg-bg-tertiary text-text-primary hover:bg-bg-elevated hover:border-border"
                          : "bg-bg-tertiary text-text-tertiary italic hover:bg-bg-elevated hover:border-border"
                      }`}
                      title="Click to edit notes"
                    >
                      {notes ? (
                        <div dangerouslySetInnerHTML={{ __html: renderMarkdownWithLinks(notes) }} />
                      ) : (
                        "Click to add notes..."
                      )}
                    </div>
                  )}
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
                  <div className="mb-3">
                    <h3 className="text-sm font-medium text-text-secondary">
                      Task Details
                      {isEditingTask && (
                        <span className="ml-2 text-xs text-text-tertiary font-normal">
                          {savingTask ? "(Saving...)" : "(Ctrl+Enter to save, Esc to cancel)"}
                        </span>
                      )}
                    </h3>
                    {!isEditingTask && (
                      <button
                        onClick={() => setIsEditingTask(true)}
                        className="text-xs text-accent hover:text-accent-hover transition-colors mt-1 underline-offset-2 hover:underline"
                        title="Press 'e' to edit"
                      >
                        Edit
                      </button>
                    )}
                  </div>

                  <div className="space-y-4">
                    {/* Title */}
                    <div>
                      <span className="text-xs text-text-tertiary block mb-1">Title</span>
                      {isEditingTask ? (
                        <input
                          type="text"
                          value={editedTitle}
                          onChange={(e) => setEditedTitle(e.target.value)}
                          className="input text-sm"
                          placeholder="Task title"
                          disabled={savingTask}
                        />
                      ) : (
                        <p className="text-sm text-text-primary font-medium">{primaryTask.title}</p>
                      )}
                    </div>

                    {/* Description */}
                    <div>
                      <span className="text-xs text-text-tertiary block mb-1">Description</span>
                      {isEditingTask ? (
                        <textarea
                          value={editedDescription}
                          onChange={(e) => setEditedDescription(e.target.value)}
                          className="input text-sm resize-none"
                          placeholder="Task description (optional)"
                          rows={3}
                          disabled={savingTask}
                        />
                      ) : primaryTask.description ? (
                        <p className="text-sm text-text-primary whitespace-pre-wrap">{linkifyText(primaryTask.description)}</p>
                      ) : (
                        <p className="text-sm text-text-tertiary italic">No description</p>
                      )}
                    </div>

                    {/* Status, Priority, Category Row */}
                    <div className="grid grid-cols-3 gap-3">
                      {/* Status */}
                      <div>
                        <span className="text-xs text-text-tertiary block mb-1">Status</span>
                        {isEditingTask ? (
                          <div className="relative">
                            <select
                              value={editedStatus}
                              onChange={(e) => setEditedStatus(e.target.value)}
                              className="input text-sm pr-8 appearance-none cursor-pointer w-full"
                              disabled={savingTask}
                              style={{
                                backgroundImage: 'none'
                              }}
                            >
                              <option value="pending">Pending</option>
                              <option value="done">Done</option>
                              <option value="archived">Archived</option>
                            </select>
                            <div className="absolute inset-y-0 right-0 flex items-center pr-2 pointer-events-none">
                              <svg className="w-3 h-3 text-text-tertiary" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                                <path d="M19 9l-7 7-7-7"></path>
                              </svg>
                            </div>
                          </div>
                        ) : (
                          <span
                            className={`px-2 py-0.5 text-xs rounded font-medium ${
                              primaryTask.status === "done" ? "badge-success" : "badge-warning"
                            }`}
                          >
                            {primaryTask.status}
                          </span>
                        )}
                      </div>

                      {/* Priority */}
                      <div>
                        <span className="text-xs text-text-tertiary block mb-1">Priority</span>
                        {isEditingTask ? (
                          <div className="relative">
                            <select
                              value={editedPriority}
                              onChange={(e) => setEditedPriority(Number(e.target.value))}
                              className="input text-sm pr-8 appearance-none cursor-pointer w-full"
                              disabled={savingTask}
                              style={{
                                backgroundImage: 'none'
                              }}
                            >
                              <option value={1}>🟢 Low</option>
                              <option value={2}>🟡 Medium</option>
                              <option value={3}>🔴 High</option>
                            </select>
                            <div className="absolute inset-y-0 right-0 flex items-center pr-2 pointer-events-none">
                              <svg className="w-3 h-3 text-text-tertiary" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                                <path d="M19 9l-7 7-7-7"></path>
                              </svg>
                            </div>
                          </div>
                        ) : (
                          <span
                            className={`px-2 py-0.5 text-xs rounded font-medium ${
                              getPriorityBadge(primaryTask.priority).className
                            }`}
                          >
                            {getPriorityBadge(primaryTask.priority).text}
                          </span>
                        )}
                      </div>

                      {/* Category */}
                      <div>
                        <span className="text-xs text-text-tertiary block mb-1">Category</span>
                        {isEditingTask ? (
                          <div className="relative">
                            <select
                              value={editedCategory}
                              onChange={(e) => setEditedCategory(e.target.value)}
                              className="input text-sm pr-8 appearance-none cursor-pointer w-full"
                              disabled={savingTask}
                              style={{
                                backgroundImage: 'none'
                              }}
                            >
                              <option value="">None</option>
                              {categories.map((cat: any) => (
                                <option key={cat.id} value={cat.name}>
                                  {cat.name.charAt(0).toUpperCase() + cat.name.slice(1)}
                                </option>
                              ))}
                            </select>
                            <div className="absolute inset-y-0 right-0 flex items-center pr-2 pointer-events-none">
                              <svg className="w-3 h-3 text-text-tertiary" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                                <path d="M19 9l-7 7-7-7"></path>
                              </svg>
                            </div>
                          </div>
                        ) : primaryTask.category ? (() => {
                          const categoryObj = getCategoryByName(primaryTask.category);
                          const bgColor = categoryObj?.color || "#6b7280";
                          return (
                            <span
                              className="text-xs px-2 py-0.5 rounded capitalize font-medium"
                              style={{
                                backgroundColor: `${bgColor}20`,
                                color: bgColor,
                                border: `1px solid ${bgColor}40`
                              }}
                            >
                              {primaryTask.category}
                            </span>
                          );
                        })() : (
                          <span className="text-sm text-text-tertiary italic">No category</span>
                        )}
                      </div>
                    </div>

                    {/* Due Date and Reminder Row */}
                    <div className="grid grid-cols-2 gap-3">
                      {/* Due Date */}
                      <div>
                        <span className="text-xs text-text-tertiary block mb-1">Due Date</span>
                        {isEditingTask ? (
                          <DateTimePicker
                            selected={editedDueDate ? new Date(editedDueDate) : null}
                            onChange={(date) => setEditedDueDate(date ? date.toISOString() : null)}
                            placeholderText="Select due date and time"
                            disabled={savingTask}
                            className="text-sm"
                          />
                        ) : primaryTask.due_date ? (
                          <p className="text-sm text-text-primary">
                            {new Date(primaryTask.due_date).toLocaleString()}
                          </p>
                        ) : (
                          <span className="text-sm text-text-tertiary italic">No due date</span>
                        )}
                      </div>

                      {/* Reminder */}
                      <div>
                        <span className="text-xs text-text-tertiary block mb-1">Reminder</span>
                        {isEditingTask ? (
                          <ReminderInput
                            value={editedReminderAt}
                            onChange={setEditedReminderAt}
                          />
                        ) : primaryTask.reminder_at ? (
                          <div className="flex items-center gap-2 p-2 bg-accent/10 border border-accent/30 rounded text-sm">
                            <span>🔔</span>
                            <span className="text-text-primary font-medium">
                              {formatReminderDisplay(primaryTask.reminder_at)}
                            </span>
                            {primaryTask.reminder_sent && (
                              <span className="text-xs text-text-tertiary ml-auto">(sent)</span>
                            )}
                          </div>
                        ) : (
                          <span className="text-sm text-text-tertiary italic">No reminder set</span>
                        )}
                      </div>
                    </div>

                    {/* AI Confidence (read-only) */}
                    {primaryTask.ai_extracted && primaryTask.ai_confidence && (
                      <div>
                        <span className="text-xs text-text-tertiary block mb-1">AI Confidence</span>
                        <span className="text-sm text-text-primary">
                          {(primaryTask.ai_confidence * 100).toFixed(0)}%
                        </span>
                      </div>
                    )}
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
                        onClick={() => onTaskClick?.(t)}
                        className={`group bg-bg-tertiary rounded-lg p-3 border border-border-subtle transition-all ${
                          onTaskClick
                            ? 'cursor-pointer hover:bg-bg-elevated hover:border-accent hover:shadow-lg'
                            : ''
                        }`}
                        title={onTaskClick ? "Click to view task details" : undefined}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex-1">
                            <p className="text-sm font-medium text-text-primary">
                              {t.title}
                            </p>
                            {t.description && (
                              <p className="text-xs text-text-secondary mt-1 line-clamp-2">
                                {linkifyText(t.description)}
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
                        <div className="flex items-center justify-between gap-2 mt-2">
                          <div className="flex items-center gap-2">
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
                          {onTaskClick && (
                            <span className="text-xs text-accent opacity-0 group-hover:opacity-100 transition-opacity">
                              View Details →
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
        <div className="border-t border-border-subtle px-6 py-4 flex justify-end">
          <button onClick={onClose} className="btn-secondary">
            Close
          </button>
        </div>
      </div>

      {/* Expanded Screenshot Lightbox */}
      {expandedScreenshot && displayScreenshot && (
        <div
          className="fixed inset-0 bg-black/95 backdrop-blur-sm flex items-center justify-center z-[60] p-4"
          onClick={() => setExpandedScreenshot(false)}
        >
          <div className="relative max-w-full max-h-full flex items-center justify-center">
            <button
              onClick={() => setExpandedScreenshot(false)}
              className="absolute top-4 right-4 text-white hover:text-gray-300 text-3xl leading-none transition-colors z-10"
              title="Close (Esc)"
            >
              ×
            </button>
            <img
              src={convertFileSrc(displayScreenshot.file_path)}
              alt={displayScreenshot.filename}
              className="max-w-full max-h-[90vh] object-contain"
              onClick={(e) => e.stopPropagation()}
            />
          </div>
        </div>
      )}
    </div>
  );
}
