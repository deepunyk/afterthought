import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useState } from "react";
import DateTimePicker from "./DateTimePicker";
import ConfirmDialog from "./ConfirmDialog";
import { renderMarkdownWithLinks, linkifyText } from "../utils/linkify";
import { formatHumanFriendlyDate, formatHumanFriendlyDateTime, parseAppDate } from "../utils/dateUtils";
import { open } from "@tauri-apps/plugin-shell";
import { Screenshot, Task, CustomCategory } from "../types";
import { getPriorityBadge } from "../utils/taskHelpers";
import { getCategoryByName } from "../utils/categoryHelpers";
import { debugLog } from "../utils/logger";
import {
  EVENTS,
  DEFAULT_TASK_LIMIT,
  DEFAULT_OFFSET,
  AUTO_SAVE_FEEDBACK_DURATION_MS,
} from "../constants";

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
  const [notes, setNotes] = useState<string>("");
  const [isEditingNotes, setIsEditingNotes] = useState(false);
  const [savingNotes, setSavingNotes] = useState(false);

  // Task editing state - now using inline editing per field
  const [editedTitle, setEditedTitle] = useState("");
  const [editedDescription, setEditedDescription] = useState("");
  const [editedStatus, setEditedStatus] = useState("pending");
  const [editedPriority, setEditedPriority] = useState(1);
  const [editedCategory, setEditedCategory] = useState("");
  const [editedDueDate, setEditedDueDate] = useState<string | null>(null);
  const [editedReminderAt, setEditedReminderAt] = useState<string | null>(null);
  const [categories, setCategories] = useState<CustomCategory[]>([]);

  // Individual field editing states for inline editing (only for text fields and date/reminder pickers)
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [isEditingDescription, setIsEditingDescription] = useState(false);
  const [isEditingDueDate, setIsEditingDueDate] = useState(false);
  const [isEditingReminder, setIsEditingReminder] = useState(false);
  const [isEditingScreenshotTitle, setIsEditingScreenshotTitle] = useState(false);

  // Saving states
  const [savingTitle, setSavingTitle] = useState(false);
  const [savingDescription, setSavingDescription] = useState(false);
  const [savingStatus, setSavingStatus] = useState(false);
  const [savingPriority, setSavingPriority] = useState(false);
  const [savingCategory, setSavingCategory] = useState(false);
  const [savingDueDate, setSavingDueDate] = useState(false);
  const [savingReminder, setSavingReminder] = useState(false);
  const [savingScreenshotCategory, setSavingScreenshotCategory] = useState(false);
  const [savingScreenshotTitle, setSavingScreenshotTitle] = useState(false);
  const [expandedScreenshot, setExpandedScreenshot] = useState(false);
  const [justSaved, setJustSaved] = useState(false);

  // Screenshot editing state
  const [editedScreenshotCategory, setEditedScreenshotCategory] = useState<string>("");
  const [editedScreenshotTitle, setEditedScreenshotTitle] = useState<string>("");

  // Confirm dialog state
  const [confirmDialog, setConfirmDialog] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: "",
    message: "",
    onConfirm: () => {},
  });

  // If we have a task but no screenshot, try to load the related screenshot
  useEffect(() => {
    if (task && task.screenshot_id && !screenshot) {
      loadRelatedScreenshot(task.screenshot_id);
    } else if (task && !task.screenshot_id && !screenshot) {
      // Clear related screenshot if task has no screenshot_id
      setRelatedScreenshot(null);
    }
  }, [task, screenshot]);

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

  // Load screenshot notes, category, and title
  useEffect(() => {
    const currentScreenshot = screenshot || relatedScreenshot;
    if (currentScreenshot) {
      setNotes(currentScreenshot.user_notes || "");
      setEditedScreenshotCategory(currentScreenshot.category || "");
      setEditedScreenshotTitle(currentScreenshot.title || currentScreenshot.filename || "");
    }
  }, [screenshot, relatedScreenshot]);

  // Load categories for task editing
  useEffect(() => {
    loadCategories();

    // Listen for category updates
    const categoryUpdateUnlisten = listen(EVENTS.CATEGORIES_UPDATED, () => {
      if (import.meta.env.DEV) {
        debugLog("UnifiedDetail: categories-updated event received");
      }
      loadCategories();
    });

    // Listen for task updates to refresh the current task if it was updated elsewhere
    const taskUpdateUnlisten = listen(EVENTS.TASK_UPDATED, async () => {
      if (import.meta.env.DEV) {
        debugLog("UnifiedDetail: task-updated event received, justSaved:", justSaved);
      }

      // Skip refresh if we just saved (to prevent overwriting local changes)
      if (justSaved) {
        if (import.meta.env.DEV) {
          debugLog("Skipping refresh because we just saved");
        }
        return;
      }

      // If we're viewing a task, refresh it from backend to get latest data
      // BUT: Don't update editing fields if user is currently editing to avoid interference
      const isAnyFieldEditing = isEditingTitle || isEditingDescription || isEditingDueDate || isEditingReminder;
      if (task && !isAnyFieldEditing) {
        try {
          const allTasks = await invoke<Task[]>("get_tasks", {
            status: null,
            limit: DEFAULT_TASK_LIMIT,
            offset: DEFAULT_OFFSET,
          });
          const updatedTask = allTasks.find((t) => t.id === task.id);

          if (updatedTask) {
            // Update local task fields to match backend
            Object.assign(task, updatedTask);

            // Update viewing fields (not editing fields - those should only update when user is not editing)
            setEditedTitle(updatedTask.title);
            setEditedDescription(updatedTask.description || "");
            setEditedStatus(updatedTask.status);
            setEditedPriority(updatedTask.priority);
            setEditedCategory(updatedTask.category || "");
            setEditedDueDate(updatedTask.due_date || null);
            setEditedReminderAt(updatedTask.reminder_at || null);
          }
        } catch (error) {
          console.error("Failed to refresh task:", error);
        }
      }
    });

    // Listen for screenshot category updates
    const screenshotCategoryUpdateUnlisten = listen(EVENTS.SCREENSHOT_CATEGORY_UPDATED, async () => {
      if (import.meta.env.DEV) {
        debugLog("UnifiedDetail: screenshot-category-updated event received");
      }

      // Refresh related tasks in case a task was created
      const currentScreenshot = screenshot || relatedScreenshot;
      if (currentScreenshot) {
        loadRelatedTasks(currentScreenshot.id);
      }
    });

    return () => {
      categoryUpdateUnlisten.then((fn) => fn());
      taskUpdateUnlisten.then((fn) => fn());
      screenshotCategoryUpdateUnlisten.then((fn) => fn());
    };
  }, [task, isEditingTitle, isEditingDescription, isEditingDueDate, isEditingReminder, justSaved]);

  // Initialize task editing fields
  useEffect(() => {
    if (task) {
      setEditedTitle(task.title);
      setEditedDescription(task.description || "");
      setEditedStatus(task.status);
      setEditedPriority(task.priority);
      setEditedCategory(task.category || "");
      setEditedDueDate(task.due_date || null);
      setEditedReminderAt(task.reminder_at || null);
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
      // Don't handle keyboard shortcuts if confirm dialog is open - let it handle its own events
      if (confirmDialog.isOpen) return;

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
          e.stopPropagation(); // Prevent ESC from propagating to parent components
        } else if (isEditingNotes) {
          const currentScreenshot = screenshot || relatedScreenshot;
          setNotes(currentScreenshot?.user_notes || "");
          setIsEditingNotes(false);
          e.preventDefault();
          e.stopPropagation(); // Prevent ESC from propagating to parent components
        } else if (isEditingTitle) {
          setEditedTitle(task?.title || "");
          setIsEditingTitle(false);
          e.preventDefault();
          e.stopPropagation(); // Prevent ESC from propagating to parent components
        } else if (isEditingDescription) {
          setEditedDescription(task?.description || "");
          setIsEditingDescription(false);
          e.preventDefault();
          e.stopPropagation(); // Prevent ESC from propagating to parent components
        } else if (isEditingDueDate) {
          setIsEditingDueDate(false);
          e.preventDefault();
          e.stopPropagation(); // Prevent ESC from propagating to parent components
        } else if (isEditingReminder) {
          setIsEditingReminder(false);
          e.preventDefault();
          e.stopPropagation(); // Prevent ESC from propagating to parent components
        } else {
          e.preventDefault();
          e.stopPropagation(); // Prevent ESC from propagating to parent components
          onClose();
        }
      }

      // Enter to save (only for text fields - dropdowns and pickers auto-save)
      // For textareas: Shift+Enter adds new line, Enter saves
      if (e.key === "Enter" && !e.shiftKey) {
        if (isEditingNotes) {
          e.preventDefault();
          saveNotes();
        } else if (isEditingTitle) {
          e.preventDefault();
          saveTitle();
        } else if (isEditingDescription) {
          e.preventDefault();
          saveDescription();
        }
      }

      // Arrow keys for navigation (only when not editing)
      const isAnyEditing = isEditingNotes || isEditingTitle || isEditingDescription || isEditingDueDate || isEditingReminder;
      if (!isTyping && !isAnyEditing) {
        if (e.key === "ArrowRight" && hasNext && onNext) {
          e.preventDefault();
          onNext();
        } else if (e.key === "ArrowLeft" && hasPrev && onPrev) {
          e.preventDefault();
          onPrev();
        }
      }

      // 'd' to mark task as done (only when viewing task and not editing)
      if (!isTyping && !isAnyEditing && e.key === "d" && primaryTask) {
        e.preventDefault();
        toggleTaskDone();
      }
    };

    window.addEventListener("keydown", handleKeydown);
    return () => window.removeEventListener("keydown", handleKeydown);
  }, [onClose, isEditingNotes, isEditingTitle, isEditingDescription, isEditingDueDate, isEditingReminder, notes, editedTitle, editedDescription, editedStatus, editedPriority, editedCategory, editedDueDate, editedReminderAt, onNext, onPrev, hasNext, hasPrev, primaryTask, expandedScreenshot, task, confirmDialog.isOpen]);

  const loadRelatedScreenshot = async (screenshotId: string) => {
    try {
      const screenshots = await invoke<Screenshot[]>("get_screenshots", {
        limit: 10000,
        offset: 0,
      });
      const found = screenshots.find((s) => s.id === screenshotId);
      setRelatedScreenshot(found || null);
    } catch (error) {
      console.error("Failed to load screenshot:", error);
    }
  };

  const loadRelatedTasks = async (screenshotId: string) => {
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
      setConfirmDialog({
        isOpen: true,
        title: "Error",
        message: `Failed to save notes: ${error}`,
        onConfirm: () => setConfirmDialog(prev => ({ ...prev, isOpen: false })),
      });
    } finally {
      setSavingNotes(false);
    }
  };

  const saveScreenshotTitle = async () => {
    const currentScreenshot = screenshot || relatedScreenshot;
    if (!currentScreenshot) return;

    setSavingScreenshotTitle(true);
    try {
      await invoke("update_screenshot_title", {
        screenshotId: currentScreenshot.id,
        title: editedScreenshotTitle,
      });

      // Update local screenshot object to reflect changes immediately
      currentScreenshot.title = editedScreenshotTitle;

      // If we're using relatedScreenshot, update that state too
      if (relatedScreenshot) {
        setRelatedScreenshot({ ...relatedScreenshot, title: editedScreenshotTitle });
      }

      setIsEditingScreenshotTitle(false);
      setJustSaved(true);
      setTimeout(() => setJustSaved(false), AUTO_SAVE_FEEDBACK_DURATION_MS);
    } catch (error) {
      if (import.meta.env.DEV) {
        console.error("Failed to save screenshot title:", error);
      }
      setConfirmDialog({
        isOpen: true,
        title: "Error",
        message: `Failed to save title: ${error}`,
        onConfirm: () => setConfirmDialog(prev => ({ ...prev, isOpen: false })),
      });
    } finally {
      setSavingScreenshotTitle(false);
    }
  };

  const saveTitle = async () => {
    if (!task) return;
    setSavingTitle(true);
    try {
      await invoke("update_task", {
        taskId: task.id,
        title: editedTitle !== task.title ? editedTitle : null,
        description: null,
        category: null,
        priority: null,
        status: null,
        dueDate: null,
        reminderAt: null,
      });
      task.title = editedTitle;
      setJustSaved(true);
      setIsEditingTitle(false);
      setTimeout(() => setJustSaved(false), AUTO_SAVE_FEEDBACK_DURATION_MS);
    } catch (error) {
      if (import.meta.env.DEV) {
        console.error("Failed to save title:", error);
      }
      setConfirmDialog({
        isOpen: true,
        title: "Error",
        message: `Failed to save title: ${error}`,
        onConfirm: () => setConfirmDialog(prev => ({ ...prev, isOpen: false })),
      });
    } finally {
      setSavingTitle(false);
    }
  };

  const saveDescription = async () => {
    if (!task) return;
    setSavingDescription(true);
    try {
      await invoke("update_task", {
        taskId: task.id,
        title: null,
        description: editedDescription !== (task.description || "") ? (editedDescription || null) : null,
        category: null,
        priority: null,
        status: null,
        dueDate: null,
        reminderAt: null,
      });
      task.description = editedDescription || null;
      setJustSaved(true);
      setIsEditingDescription(false);
      setTimeout(() => setJustSaved(false), AUTO_SAVE_FEEDBACK_DURATION_MS);
    } catch (error) {
      if (import.meta.env.DEV) {
        console.error("Failed to save description:", error);
      }
      setConfirmDialog({
        isOpen: true,
        title: "Error",
        message: `Failed to save description: ${error}`,
        onConfirm: () => setConfirmDialog(prev => ({ ...prev, isOpen: false })),
      });
    } finally {
      setSavingDescription(false);
    }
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
    } catch (error) {
      if (import.meta.env.DEV) {
        console.error("Failed to toggle task status:", error);
      }
      setConfirmDialog({
        isOpen: true,
        title: "Error",
        message: `Failed to update task: ${error}`,
        onConfirm: () => setConfirmDialog(prev => ({ ...prev, isOpen: false })),
      });
    }
  };

  // Handle clicks on linkified URLs
  useEffect(() => {
    const handleLinkClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (import.meta.env.DEV) {
        debugLog("Click detected on:", target.tagName, target.className);
      }

      if (target.tagName === "A" && target.classList.contains("linkified-url")) {
        e.preventDefault();
        e.stopPropagation();
        const url = target.getAttribute("data-url");
        if (import.meta.env.DEV) {
          debugLog("Opening URL:", url);
        }

        if (url) {
          open(url)
            .then(() => {
              if (import.meta.env.DEV) {
                debugLog("URL opened successfully");
              }
            })
            .catch((err) => {
              if (import.meta.env.DEV) {
                console.error("Failed to open URL:", err);
              }
              setConfirmDialog({
                isOpen: true,
                title: "Error",
                message: `Failed to open URL: ${err}`,
                onConfirm: () => setConfirmDialog(prev => ({ ...prev, isOpen: false })),
              });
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

  // Determine modal width upfront to prevent resize glitch
  // Use wide layout if: we have a screenshot prop, OR task has a screenshot_id (even if not loaded yet)
  const shouldUseWideLayout = screenshot || (task && task.screenshot_id);

  return (
    <div
      className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4"
      onClick={onClose}
    >
      <div
        className={`bg-bg-elevated border border-border-emphasis rounded-2xl shadow-modal w-full max-h-[90vh] overflow-hidden flex flex-col ${shouldUseWideLayout ? 'max-w-6xl' : 'max-w-3xl'}`}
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
            {/* Task Title Editing */}
            {primaryTask && isEditingTitle ? (
              <div className="space-y-1">
                <input
                  type="text"
                  value={editedTitle}
                  onChange={(e) => setEditedTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      saveTitle();
                    } else if (e.key === "Escape") {
                      setEditedTitle(task?.title || "");
                      setIsEditingTitle(false);
                    }
                  }}
                  onBlur={saveTitle}
                  placeholder="Task title"
                  className="w-full px-2 py-1 bg-bg-primary border border-accent rounded text-lg font-semibold text-text-primary placeholder:text-text-placeholder focus:outline-none focus:ring-2 focus:ring-accent/20"
                  autoFocus
                  disabled={savingTitle}
                />
                <p className="text-xs text-text-tertiary">
                  {savingTitle ? "Saving..." : "Enter to save, Esc to cancel"}
                </p>
              </div>
            ) : primaryTask ? (
              <div
                onClick={(e) => {
                  e.stopPropagation();
                  setIsEditingTitle(true);
                }}
                className="cursor-pointer hover:opacity-70 transition-opacity"
                title="Click to edit title"
              >
                <h2 className="text-xl font-semibold text-text-primary truncate">
                  {primaryTask.title}
                </h2>
                <p className="text-sm text-text-tertiary mt-1">
                  {formatHumanFriendlyDate(primaryTask.created_at)}
                </p>
              </div>
            ) : null}

            {/* Screenshot Title Editing */}
            {!primaryTask && displayScreenshot && (
              <>
                {isEditingScreenshotTitle ? (
                  <div className="space-y-1">
                    <input
                      type="text"
                      value={editedScreenshotTitle}
                      onChange={(e) => setEditedScreenshotTitle(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          saveScreenshotTitle();
                        } else if (e.key === "Escape") {
                          setEditedScreenshotTitle(displayScreenshot.title || displayScreenshot.filename || "");
                          setIsEditingScreenshotTitle(false);
                        }
                      }}
                      onBlur={saveScreenshotTitle}
                      placeholder="Screenshot title"
                      className="w-full px-2 py-1 bg-bg-primary border border-accent rounded text-lg font-semibold text-text-primary placeholder:text-text-placeholder focus:outline-none focus:ring-2 focus:ring-accent/20"
                      autoFocus
                      disabled={savingScreenshotTitle}
                    />
                    <p className="text-xs text-text-tertiary">
                      {savingScreenshotTitle ? "Saving..." : "Enter to save, Esc to cancel"}
                    </p>
                  </div>
                ) : (
                  <div
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsEditingScreenshotTitle(true);
                    }}
                    className="cursor-pointer hover:opacity-70 transition-opacity"
                    title="Click to edit title"
                  >
                    <h2 className="text-xl font-semibold text-text-primary truncate">
                      {displayScreenshot.title || displayScreenshot.filename}
                    </h2>
                    <p className="text-sm text-text-tertiary mt-1">
                      {formatHumanFriendlyDate(displayScreenshot.taken_at)}
                    </p>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Right: Actions */}
          <div className="flex items-center gap-3 flex-shrink-0">
            {(primaryTask?.category || displayScreenshot?.category) && (() => {
              const categoryName = primaryTask?.category || displayScreenshot?.category || null;
              const categoryObj = getCategoryByName(categories, categoryName);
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
          <div className={`p-6 ${shouldUseWideLayout ? 'grid grid-cols-1 lg:grid-cols-2 gap-6' : ''}`}>
            {/* Screenshot Column */}
            {displayScreenshot && (
              <div>
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-medium text-text-secondary">
                    Image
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
                        (Enter to save, Shift+Enter for new line, Esc to cancel)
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
                        {savingNotes ? "Saving..." : "Enter to save, Shift+Enter for new line"}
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
                        <div className="break-words" style={{ overflowWrap: 'anywhere' }} dangerouslySetInnerHTML={{ __html: renderMarkdownWithLinks(notes) }} />
                      ) : (
                        "Click to add notes..."
                      )}
                    </div>
                  )}
                </div>

                {/* Screenshot Category */}
                <div className="mt-4">
                  <span className="text-xs text-text-tertiary block mb-1">
                    Category
                    {savingScreenshotCategory && (
                      <span className="ml-2 text-xs text-text-tertiary font-normal">
                        (Saving...)
                      </span>
                    )}
                  </span>
                  <select
                    value={editedScreenshotCategory}
                    onChange={async (e) => {
                      const newCategory = e.target.value;
                      setEditedScreenshotCategory(newCategory);
                      // Save immediately on selection
                      if (!displayScreenshot) return;
                      setSavingScreenshotCategory(true);
                      try {
                        await invoke("update_screenshot_category", {
                          screenshotId: displayScreenshot.id,
                          category: newCategory || null,
                        });
                        // Update the screenshot object
                        displayScreenshot.category = newCategory || null;
                        setJustSaved(true);
                        setTimeout(() => setJustSaved(false), AUTO_SAVE_FEEDBACK_DURATION_MS);
                      } catch (error) {
                        if (import.meta.env.DEV) {
                          console.error("Failed to save screenshot category:", error);
                        }
                        setConfirmDialog({
                          isOpen: true,
                          title: "Error",
                          message: `Failed to save category: ${error}`,
                          onConfirm: () => setConfirmDialog(prev => ({ ...prev, isOpen: false })),
                        });
                      } finally {
                        setSavingScreenshotCategory(false);
                      }
                    }}
                    className="text-sm cursor-pointer w-full px-3 py-2.5 rounded-lg border font-medium transition-all focus:outline-none focus:ring-2 focus:ring-accent/20 disabled:opacity-50 capitalize appearance-none bg-no-repeat bg-right pr-8"
                    style={
                      editedScreenshotCategory
                        ? (() => {
                            const categoryObj = getCategoryByName(categories, editedScreenshotCategory);
                            const bgColor = categoryObj?.color || "#6b7280";
                            return {
                              backgroundColor: `${bgColor}15`,
                              borderColor: `${bgColor}40`,
                              color: bgColor,
                              backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath fill='%23666' d='M2.5 4.5L6 8l3.5-3.5'/%3E%3C/svg%3E")`,
                              backgroundPosition: 'right 0.75rem center',
                              backgroundSize: '12px 12px'
                            };
                          })()
                        : {
                            backgroundColor: 'var(--color-bg-tertiary)',
                            borderColor: 'var(--color-border-subtle)',
                            color: 'var(--color-text-primary)',
                            backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath fill='%23666' d='M2.5 4.5L6 8l3.5-3.5'/%3E%3C/svg%3E")`,
                            backgroundPosition: 'right 0.75rem center',
                            backgroundSize: '12px 12px'
                          }
                    }
                    disabled={savingScreenshotCategory}
                  >
                    <option value="">None</option>
                    {categories.map((cat: any) => (
                      <option key={cat.id} value={cat.name}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Extracted Text */}
                {displayScreenshot.extracted_text && (
                  <div className="mt-4">
                    <h4 className="text-sm font-medium text-text-secondary mb-2">
                      Extracted Text
                    </h4>
                    <div className="bg-bg-tertiary rounded-lg p-4 max-h-64 overflow-y-auto">
                      <p className="text-sm text-text-primary whitespace-pre-wrap break-words" style={{ overflowWrap: 'anywhere' }}>
                        {linkifyText(displayScreenshot.extracted_text)}
                      </p>
                    </div>
                  </div>
                )}

                {/* Screenshot Metadata */}
                <div className="mt-4">
                  <h4 className="text-sm font-medium text-text-secondary mb-2">
                    Image Info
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
                    </h3>
                  </div>

                  <div className="space-y-4">
                    {/* Description - Inline editing like notes */}
                    <div>
                      <span className="text-xs text-text-tertiary block mb-1">
                        Description
                        {isEditingDescription && (
                          <span className="ml-2 text-xs text-text-tertiary font-normal">
                            (Enter to save, Shift+Enter for new line, Esc to cancel)
                          </span>
                        )}
                      </span>
                      {isEditingDescription ? (
                        <div className="space-y-2">
                          <textarea
                            value={editedDescription}
                            onChange={(e) => setEditedDescription(e.target.value)}
                            placeholder="Add task description..."
                            className="w-full px-3 py-2 bg-bg-primary border border-accent rounded-lg text-text-primary placeholder:text-text-placeholder focus:outline-none focus:ring-2 focus:ring-accent/20 transition-all duration-150 resize-none disabled:opacity-50"
                            rows={4}
                            autoFocus
                            disabled={savingDescription}
                          />
                          <p className="text-xs text-text-tertiary">
                            {savingDescription ? "Saving..." : "Enter to save, Shift+Enter for new line"}
                          </p>
                        </div>
                      ) : (
                        <div
                          onClick={(e) => {
                            // Don't enter edit mode if clicking on a link
                            if ((e.target as HTMLElement).tagName === "A") {
                              return;
                            }
                            setIsEditingDescription(true);
                          }}
                          className={`rounded-lg p-4 text-sm cursor-pointer transition-all border border-transparent ${
                            primaryTask.description
                              ? "bg-bg-tertiary text-text-primary hover:bg-bg-elevated hover:border-border"
                              : "bg-bg-tertiary text-text-tertiary italic hover:bg-bg-elevated hover:border-border"
                          }`}
                          title="Click to edit description"
                        >
                          {primaryTask.description ? (
                            <div className="whitespace-pre-wrap break-words" style={{ overflowWrap: 'anywhere' }}>{linkifyText(primaryTask.description)}</div>
                          ) : (
                            "Click to add description..."
                          )}
                        </div>
                      )}
                    </div>

                    {/* Status, Priority, Category Row */}
                    <div className="grid grid-cols-3 gap-3">
                      {/* Status */}
                      <div>
                        <span className="text-xs text-text-tertiary block mb-1">
                          Status
                          {savingStatus && (
                            <span className="ml-2 text-xs text-text-tertiary font-normal">
                              (Saving...)
                            </span>
                          )}
                        </span>
                        <select
                          value={editedStatus}
                          onChange={async (e) => {
                            setEditedStatus(e.target.value);
                            // Save immediately on selection
                            const newStatus = e.target.value;
                            if (!task) return;
                            setSavingStatus(true);
                            try {
                              await invoke("update_task", {
                                taskId: task.id,
                                title: null,
                                description: null,
                                category: null,
                                priority: null,
                                status: newStatus !== task.status ? newStatus : null,
                                dueDate: null,
                                reminderAt: null,
                              });
                              task.status = newStatus;
                              setJustSaved(true);
                              setTimeout(() => setJustSaved(false), AUTO_SAVE_FEEDBACK_DURATION_MS);
                            } catch (error) {
                              if (import.meta.env.DEV) {
                                console.error("Failed to save status:", error);
                              }
                              setConfirmDialog({
                                isOpen: true,
                                title: "Error",
                                message: `Failed to save status: ${error}`,
                                onConfirm: () => setConfirmDialog(prev => ({ ...prev, isOpen: false })),
                              });
                            } finally {
                              setSavingStatus(false);
                            }
                          }}
                          className={`text-sm cursor-pointer w-full px-3 py-2.5 rounded-lg border font-medium transition-all focus:outline-none focus:ring-2 focus:ring-accent/20 disabled:opacity-50 appearance-none bg-no-repeat bg-right pr-8 ${
                            editedStatus === "done"
                              ? "bg-success/10 border-success/30 text-success hover:bg-success/20"
                              : "bg-warning/10 border-warning/30 text-warning hover:bg-warning/20"
                          }`}
                          style={{
                            backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath fill='%23666' d='M2.5 4.5L6 8l3.5-3.5'/%3E%3C/svg%3E")`,
                            backgroundPosition: 'right 0.75rem center',
                            backgroundSize: '12px 12px'
                          }}
                          disabled={savingStatus}
                        >
                          <option value="pending">⏳ Pending</option>
                          <option value="done">✅ Done</option>
                        </select>
                      </div>

                      {/* Priority */}
                      <div>
                        <span className="text-xs text-text-tertiary block mb-1">
                          Priority
                          {savingPriority && (
                            <span className="ml-2 text-xs text-text-tertiary font-normal">
                              (Saving...)
                            </span>
                          )}
                        </span>
                        <select
                          value={editedPriority}
                          onChange={async (e) => {
                            const newPriority = Number(e.target.value);
                            setEditedPriority(newPriority);
                            // Save immediately on selection
                            if (!task) return;
                            setSavingPriority(true);
                            try {
                              await invoke("update_task", {
                                taskId: task.id,
                                title: null,
                                description: null,
                                category: null,
                                priority: newPriority !== task.priority ? newPriority : null,
                                status: null,
                                dueDate: null,
                                reminderAt: null,
                              });
                              task.priority = newPriority;
                              setJustSaved(true);
                              setTimeout(() => setJustSaved(false), AUTO_SAVE_FEEDBACK_DURATION_MS);
                            } catch (error) {
                              if (import.meta.env.DEV) {
                                console.error("Failed to save priority:", error);
                              }
                              setConfirmDialog({
                                isOpen: true,
                                title: "Error",
                                message: `Failed to save priority: ${error}`,
                                onConfirm: () => setConfirmDialog(prev => ({ ...prev, isOpen: false })),
                              });
                            } finally {
                              setSavingPriority(false);
                            }
                          }}
                          className={`text-sm cursor-pointer w-full px-3 py-2.5 rounded-lg border font-medium transition-all focus:outline-none focus:ring-2 focus:ring-accent/20 disabled:opacity-50 appearance-none bg-no-repeat bg-right pr-8 ${
                            editedPriority === 3
                              ? "bg-priority-high/10 border-priority-high/30 text-priority-high hover:bg-priority-high/20"
                              : editedPriority === 2
                              ? "bg-priority-medium/10 border-priority-medium/30 text-priority-medium hover:bg-priority-medium/20"
                              : "bg-priority-low/10 border-priority-low/30 text-priority-low hover:bg-priority-low/20"
                          }`}
                          style={{
                            backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath fill='%23666' d='M2.5 4.5L6 8l3.5-3.5'/%3E%3C/svg%3E")`,
                            backgroundPosition: 'right 0.75rem center',
                            backgroundSize: '12px 12px'
                          }}
                          disabled={savingPriority}
                        >
                          <option value={1}>🟢 Low</option>
                          <option value={2}>🟡 Medium</option>
                          <option value={3}>🔴 High</option>
                        </select>
                      </div>

                      {/* Category */}
                      <div>
                        <span className="text-xs text-text-tertiary block mb-1">
                          Category
                          {savingCategory && (
                            <span className="ml-2 text-xs text-text-tertiary font-normal">
                              (Saving...)
                            </span>
                          )}
                        </span>
                        <select
                          value={editedCategory}
                          onChange={async (e) => {
                            const newCategory = e.target.value;
                            setEditedCategory(newCategory);
                            // Save immediately on selection
                            if (!task) return;
                            setSavingCategory(true);
                            try {
                              await invoke("update_task", {
                                taskId: task.id,
                                title: null,
                                description: null,
                                category: newCategory || null, // Always update - empty string becomes null
                                priority: null,
                                status: null,
                                dueDate: null,
                                reminderAt: null,
                              });
                              task.category = newCategory || null;
                              setEditedCategory(newCategory); // Keep state in sync
                              setJustSaved(true);
                              setTimeout(() => setJustSaved(false), AUTO_SAVE_FEEDBACK_DURATION_MS);
                            } catch (error) {
                              if (import.meta.env.DEV) {
                                console.error("Failed to save category:", error);
                              }
                              setConfirmDialog({
                                isOpen: true,
                                title: "Error",
                                message: `Failed to save category: ${error}`,
                                onConfirm: () => setConfirmDialog(prev => ({ ...prev, isOpen: false })),
                              });
                            } finally {
                              setSavingCategory(false);
                            }
                          }}
                          className="text-sm cursor-pointer w-full px-3 py-2.5 rounded-lg border font-medium transition-all focus:outline-none focus:ring-2 focus:ring-accent/20 disabled:opacity-50 capitalize appearance-none bg-no-repeat bg-right pr-8"
                          style={
                            editedCategory
                              ? (() => {
                                  const categoryObj = getCategoryByName(categories, editedCategory);
                                  const bgColor = categoryObj?.color || "#6b7280";
                                  return {
                                    backgroundColor: `${bgColor}15`,
                                    borderColor: `${bgColor}40`,
                                    color: bgColor,
                                    backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath fill='%23666' d='M2.5 4.5L6 8l3.5-3.5'/%3E%3C/svg%3E")`,
                                    backgroundPosition: 'right 0.75rem center',
                                    backgroundSize: '12px 12px'
                                  };
                                })()
                              : {
                                  backgroundColor: 'var(--color-bg-tertiary)',
                                  borderColor: 'var(--color-border-subtle)',
                                  color: 'var(--color-text-primary)',
                                  backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath fill='%23666' d='M2.5 4.5L6 8l3.5-3.5'/%3E%3C/svg%3E")`,
                                  backgroundPosition: 'right 0.75rem center',
                                  backgroundSize: '12px 12px'
                                }
                          }
                          disabled={savingCategory}
                        >
                          <option value="">None</option>
                          {categories.map((cat: any) => (
                            <option key={cat.id} value={cat.name}>
                              {cat.name.charAt(0).toUpperCase() + cat.name.slice(1)}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Due Date and Reminder Row */}
                    <div className="grid grid-cols-2 gap-3">
                      {/* Due Date */}
                      <div>
                        <span className="text-xs text-text-tertiary block mb-1">
                          Due Date
                          {savingDueDate && (
                            <span className="ml-2 text-xs text-text-tertiary font-normal">
                              (Saving...)
                            </span>
                          )}
                        </span>
                        {isEditingDueDate ? (
                          <DateTimePicker
                            selected={editedDueDate ? parseAppDate(editedDueDate) : null}
                            onChange={(date) => {
                              // Just update the state, don't save yet
                              const newDueDate = date ? date.toISOString() : null;
                              setEditedDueDate(newDueDate);
                            }}
                            onCalendarClose={async () => {
                              // Auto-save when picker closes
                              if (!task) return;
                              setSavingDueDate(true);
                              try {
                                await invoke("update_task", {
                                  taskId: task.id,
                                  title: null,
                                  description: null,
                                  category: null,
                                  priority: null,
                                  status: null,
                                  dueDate: editedDueDate !== task.due_date ? editedDueDate : null,
                                  reminderAt: null,
                                });
                                task.due_date = editedDueDate;
                                setJustSaved(true);
                                setIsEditingDueDate(false);
                                setTimeout(() => setJustSaved(false), AUTO_SAVE_FEEDBACK_DURATION_MS);
                              } catch (error) {
                                if (import.meta.env.DEV) {
                                  console.error("Failed to save due date:", error);
                                }
                                setConfirmDialog({
                                  isOpen: true,
                                  title: "Error",
                                  message: `Failed to save due date: ${error}`,
                                  onConfirm: () => setConfirmDialog(prev => ({ ...prev, isOpen: false })),
                                });
                              } finally {
                                setSavingDueDate(false);
                              }
                            }}
                            placeholderText="Select due date and time"
                            disabled={savingDueDate}
                            className="text-sm"
                            open={true}
                          />
                        ) : primaryTask.due_date ? (
                          <p
                            onClick={() => setIsEditingDueDate(true)}
                            className="text-sm text-text-primary cursor-pointer hover:opacity-70 transition-opacity p-2 bg-bg-tertiary rounded border border-border-subtle"
                            title="Click to edit due date"
                          >
                            📅 {formatHumanFriendlyDateTime(primaryTask.due_date)}
                          </p>
                        ) : (
                          <span
                            onClick={() => setIsEditingDueDate(true)}
                            className="text-sm text-text-tertiary italic cursor-pointer hover:opacity-70 block p-2 bg-bg-tertiary rounded border border-border-subtle hover:border-accent transition-colors"
                            title="Click to set due date"
                          >
                            No due date
                          </span>
                        )}
                      </div>

                      {/* Reminder */}
                      <div>
                        <span className="text-xs text-text-tertiary block mb-1">
                          Reminder
                          {savingReminder && (
                            <span className="ml-2 text-xs text-text-tertiary font-normal">
                              (Saving...)
                            </span>
                          )}
                        </span>
                        {isEditingReminder ? (
                          <DateTimePicker
                            selected={editedReminderAt ? parseAppDate(editedReminderAt) : null}
                            onChange={(date) => {
                              // Just update the state, don't save yet
                              const newReminder = date ? date.toISOString() : null;
                              setEditedReminderAt(newReminder);
                            }}
                            onCalendarClose={async () => {
                              // Auto-save when picker closes
                              if (!task) return;
                              setSavingReminder(true);
                              try {
                                await invoke("update_task", {
                                  taskId: task.id,
                                  title: null,
                                  description: null,
                                  category: null,
                                  priority: null,
                                  status: null,
                                  dueDate: null,
                                  reminderAt: editedReminderAt !== task.reminder_at ? editedReminderAt : null,
                                });
                                task.reminder_at = editedReminderAt;
                                setJustSaved(true);
                                setIsEditingReminder(false);
                                setTimeout(() => setJustSaved(false), AUTO_SAVE_FEEDBACK_DURATION_MS);
                              } catch (error) {
                                if (import.meta.env.DEV) {
                                  console.error("Failed to save reminder:", error);
                                }
                                setConfirmDialog({
                                  isOpen: true,
                                  title: "Error",
                                  message: `Failed to save reminder: ${error}`,
                                  onConfirm: () => setConfirmDialog(prev => ({ ...prev, isOpen: false })),
                                });
                              } finally {
                                setSavingReminder(false);
                              }
                            }}
                            placeholderText="Select reminder date and time"
                            disabled={savingReminder}
                            className="text-sm"
                            open={true}
                            minDate={new Date()}
                          />
                        ) : primaryTask.reminder_at ? (
                          <p
                            onClick={() => setIsEditingReminder(true)}
                            className="text-sm text-text-primary cursor-pointer hover:opacity-70 transition-opacity p-2 bg-bg-tertiary rounded border border-border-subtle"
                            title="Click to edit reminder"
                          >
                            🔔 {formatHumanFriendlyDateTime(primaryTask.reminder_at)}
                            {primaryTask.reminder_sent && (
                              <span className="text-xs text-text-tertiary ml-2">(sent)</span>
                            )}
                          </p>
                        ) : (
                          <span
                            onClick={() => setIsEditingReminder(true)}
                            className="text-sm text-text-tertiary italic cursor-pointer hover:opacity-70 block p-2 bg-bg-tertiary rounded border border-border-subtle hover:border-accent transition-colors"
                            title="Click to set reminder"
                          >
                            No reminder set
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </>
              )}

              {/* Related Tasks (when viewing an image) */}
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

              {/* Removed loading indicator - data loads quickly in the background */}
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

      {/* Confirm Dialog */}
      <ConfirmDialog
        isOpen={confirmDialog.isOpen}
        title={confirmDialog.title}
        message={confirmDialog.message}
        confirmText="OK"
        onConfirm={confirmDialog.onConfirm}
        onCancel={() => setConfirmDialog(prev => ({ ...prev, isOpen: false }))}
        variant="warning"
        type="alert"
      />
    </div>
  );
}
