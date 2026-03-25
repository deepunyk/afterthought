import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import ConfirmDialog from "./ConfirmDialog";
import DropdownSelect from "./DropdownSelect";
import ModalLoadingFallback from "./ModalLoadingFallback";
import { linkifyText } from "../utils/linkify";
import { formatHumanFriendlyDate, formatLocalDate } from "../utils/dateUtils";
import { Task, CustomCategory, FilterType, SortType, ViewMode } from "../types";
import {
  TASKS_PER_PAGE_NORMAL,
  TASKS_PER_PAGE_COMPACT,
  DEFAULT_TASK_LIMIT,
  DEFAULT_OFFSET,
  TASK_COMPLETE_ANIMATION_DURATION_MS,
  STORAGE_KEYS,
  EVENTS
} from "../constants";
import {
  getPriorityBadge,
  isToday,
  isOverdue,
  formatReminderDisplay,
  sortTasks,
  filterTasks
} from "../utils/taskHelpers";
import { getCategoryByName, getCategoryStyles } from "../utils/categoryHelpers";

const UnifiedDetail = lazy(() => import("./UnifiedDetail"));
const TaskForm = lazy(() => import("./TaskForm"));

const SORT_OPTIONS: Array<{ value: SortType; label: string }> = [
  { value: "created", label: "Recent" },
  { value: "priority", label: "Priority" },
  { value: "due_date", label: "Due date" },
  { value: "reminder", label: "Reminder" },
];

export default function TaskList() {
  const [allTasks, setAllTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<FilterType>("pending");
  const [sortBy, setSortBy] = useState<SortType>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.TASK_SORT_BY);
    return SORT_OPTIONS.some((option) => option.value === saved)
      ? (saved as SortType)
      : "created";
  });
  const [selectedTasks, setSelectedTasks] = useState<Set<string>>(new Set());
  const [bulkSelectMode, setBulkSelectMode] = useState(false);
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.TASK_VIEW_MODE);
    return (saved === 'compact' || saved === 'normal') ? saved as ViewMode : 'normal';
  });
  const taskBatchSize = viewMode === 'compact' ? TASKS_PER_PAGE_COMPACT : TASKS_PER_PAGE_NORMAL;
  const [visibleTaskCount, setVisibleTaskCount] = useState(() => {
    const initialMode = localStorage.getItem(STORAGE_KEYS.TASK_VIEW_MODE);
    const initialBatchSize =
      initialMode === "compact" ? TASKS_PER_PAGE_COMPACT : TASKS_PER_PAGE_NORMAL;
    return initialBatchSize * 2;
  });
  const [showTaskForm, setShowTaskForm] = useState(false);
  const [categories, setCategories] = useState<CustomCategory[]>([]);
  const [focusedTaskIndex, setFocusedTaskIndex] = useState<number>(-1);
  const [completingTaskIds, setCompletingTaskIds] = useState<Set<string>>(new Set());
  const taskRefs = useRef<Map<number, HTMLDivElement>>(new Map());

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

  const loadTasks = useCallback(async () => {
    setLoading(true);
    try {
      const allResult = await invoke<Task[]>("get_tasks", {
        status: null,
        limit: DEFAULT_TASK_LIMIT,
        offset: DEFAULT_OFFSET,
      });
      setAllTasks(allResult);
    } catch (error) {
      console.error("Failed to load tasks:", error);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadCategories = async () => {
    try {
      const result = await invoke<CustomCategory[]>("get_custom_categories");
      setCategories(result);
    } catch (error) {
      console.error("Failed to load categories:", error);
    }
  };

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  useEffect(() => {
    // Load categories on mount
    loadCategories();
  }, []);

  const filteredTasks = filterTasks(allTasks, filter);
  const sortedTasks = sortTasks(filteredTasks, sortBy);
  const tasks = sortedTasks.slice(0, visibleTaskCount);
  const hasMoreTasks = tasks.length < sortedTasks.length;

  useEffect(() => {
    setVisibleTaskCount(taskBatchSize * 2);
    setFocusedTaskIndex(-1);
  }, [filter, sortBy, taskBatchSize]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.TASK_SORT_BY, sortBy);
  }, [sortBy]);

  useEffect(() => {
    setVisibleTaskCount((prev) => Math.min(Math.max(prev, taskBatchSize * 2), Math.max(sortedTasks.length, taskBatchSize * 2)));
  }, [sortedTasks.length, taskBatchSize]);

  // Scroll focused task into view when navigating with arrow keys
  useEffect(() => {
    if (focusedTaskIndex >= 0 && focusedTaskIndex < tasks.length) {
      const taskElement = taskRefs.current.get(focusedTaskIndex);
      if (taskElement) {
        // Scroll with some padding to prevent border clipping
        const scrollContainer = taskElement.closest('.overflow-y-auto');
        if (scrollContainer) {
          const containerRect = scrollContainer.getBoundingClientRect();
          const elementRect = taskElement.getBoundingClientRect();
          const padding = 8; // 8px padding from edges

          // Check if element is above the visible area
          if (elementRect.top < containerRect.top + padding) {
            scrollContainer.scrollBy({
              top: elementRect.top - containerRect.top - padding,
              behavior: 'smooth'
            });
          }
          // Check if element is below the visible area
          else if (elementRect.bottom > containerRect.bottom - padding) {
            scrollContainer.scrollBy({
              top: elementRect.bottom - containerRect.bottom + padding,
              behavior: 'smooth'
            });
          }
        }
      }
    }
  }, [focusedTaskIndex, tasks.length]);

  // Keyboard shortcuts for task management
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't trigger keyboard shortcuts if confirm dialog is open - let it handle its own events
      if (confirmDialog.isOpen) return;

      // Don't trigger if user is typing in an input/textarea (but allow checkboxes)
      const target = e.target as HTMLElement;
      const isInput = target?.tagName === 'INPUT' && (target as HTMLInputElement)?.type !== 'checkbox' && (target as HTMLInputElement)?.type !== 'radio';
      const isTyping = isInput ||
                       target?.tagName === 'TEXTAREA' ||
                       target?.tagName === 'SELECT';

      if (isTyping) return;

      // ESC to exit bulk select mode (but only if no modals are open)
      if (e.key === "Escape" && bulkSelectMode && !showTaskForm && !selectedTask) {
        e.preventDefault();
        e.stopPropagation(); // Prevent ESC from propagating to parent components
        setBulkSelectMode(false);
        setSelectedTasks(new Set());
        return;
      }

      // Press 'n' to create new task
      if (e.key === 'n' && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        setShowTaskForm(true);
        return;
      }


      // Keyboard navigation for tasks (j/k like vim)
      if (tasks.length > 0 && !selectedTask) {
        // 'j' or Down Arrow - move down
        if (e.key === 'j' || e.key === 'ArrowDown') {
          e.preventDefault();
          setFocusedTaskIndex(prev => Math.min(prev + 1, tasks.length - 1));
          return;
        }

        // 'k' or Up Arrow - move up
        if (e.key === 'k' || e.key === 'ArrowUp') {
          e.preventDefault();
          setFocusedTaskIndex(prev => Math.max(prev - 1, 0));
          return;
        }

        // 'd' or Space - toggle completion
        if ((e.key === 'd' || e.key === ' ') && focusedTaskIndex >= 0) {
          e.preventDefault();
          const task = tasks[focusedTaskIndex];
          if (task) {
            toggleTask(task.id, task.status);
          }
          return;
        }

        // 'Enter' - open task detail
        if (e.key === 'Enter' && focusedTaskIndex >= 0) {
          e.preventDefault();
          const task = tasks[focusedTaskIndex];
          if (task) {
            setSelectedTask(task);
          }
          return;
        }

        // 'Delete' or 'Backspace' - delete task
        if ((e.key === 'Delete' || e.key === 'Backspace') && focusedTaskIndex >= 0) {
          e.preventDefault();
          const task = tasks[focusedTaskIndex];
          if (task) {
            setConfirmDialog({
              isOpen: true,
              title: "Delete Task",
              message: `Are you sure you want to delete "${task.title}"?\nThis action cannot be undone.`,
              onConfirm: () => {
                deleteTask(task.id);
                setConfirmDialog(prev => ({ ...prev, isOpen: false }));
              },
            });
          }
          return;
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [tasks, focusedTaskIndex, selectedTask, bulkSelectMode, showTaskForm, confirmDialog.isOpen]);

  useEffect(() => {
    // Listen for task/screenshot updates
    const processUnlisten = listen(EVENTS.SCREENSHOT_PROCESSED, () => {
      setVisibleTaskCount(taskBatchSize * 2);
      if (filter !== "pending") {
        setFilter("pending");
      } else {
        loadTasks();
      }
    });

    const deleteUnlisten = listen(EVENTS.TASK_DELETED, () => {
      loadTasks();
    });

    const bulkDeleteUnlisten = listen(EVENTS.TASKS_DELETED, () => {
      loadTasks();
      setSelectedTasks(new Set());
      setBulkSelectMode(false);
    });

    const updateUnlisten = listen(EVENTS.TASK_UPDATED, () => {
      loadTasks();
    });

    const createUnlisten = listen(EVENTS.TASK_CREATED, () => {
      setVisibleTaskCount(taskBatchSize * 2);
      if (filter !== "pending") {
        setFilter("pending");
      } else {
        loadTasks();
      }
    });

    const screenshotDetailUnlisten = listen(EVENTS.SCREENSHOT_DETAIL_OPENED, () => {
      loadTasks();
    });

    const categoriesUnlisten = listen(EVENTS.CATEGORIES_UPDATED, () => {
      loadCategories();
    });

    const dataClearedUnlisten = listen(EVENTS.DATA_CLEARED, () => {
      setVisibleTaskCount(taskBatchSize * 2);
      loadTasks();
      setSelectedTasks(new Set());
      setBulkSelectMode(false);
    });

    return () => {
      processUnlisten.then((fn) => fn());
      deleteUnlisten.then((fn) => fn());
      bulkDeleteUnlisten.then((fn) => fn());
      updateUnlisten.then((fn) => fn());
      createUnlisten.then((fn) => fn());
      screenshotDetailUnlisten.then((fn) => fn());
      categoriesUnlisten.then((fn) => fn());
      dataClearedUnlisten.then((fn) => fn());
    };
  }, [loadTasks, filter, taskBatchSize]);

  const toggleTask = async (taskId: string, currentStatus: string) => {
    const newStatus = currentStatus === "done" ? "pending" : "done";

    // If marking as done, add to completing set for animation
    if (newStatus === "done") {
      setCompletingTaskIds(prev => new Set(prev).add(taskId));

      // Clear animation state after animation completes
      setTimeout(() => {
        setCompletingTaskIds(prev => {
          const newSet = new Set(prev);
          newSet.delete(taskId);
          return newSet;
        });
      }, TASK_COMPLETE_ANIMATION_DURATION_MS);
    }

    try {
      await invoke("update_task_status", {
        taskId,
        status: newStatus,
      });
      // Reload tasks after update
      await loadTasks();
    } catch (error) {
      console.error("Failed to update task:", error);
    }
  };

  const deleteTask = async (taskId: string) => {
    try {
      await invoke("delete_tasks", { taskIds: [taskId] });
      await loadTasks();
    } catch (error) {
      console.error("Failed to delete task:", error);
      setConfirmDialog({
        isOpen: true,
        title: "Error",
        message: `Failed to delete task: ${error}`,
        onConfirm: () => setConfirmDialog(prev => ({ ...prev, isOpen: false })),
      });
    }
  };

  const deleteSelectedTasks = async () => {
    if (selectedTasks.size === 0) return;

    setConfirmDialog({
      isOpen: true,
      title: "Delete Tasks",
      message: `Are you sure you want to delete ${selectedTasks.size} task${selectedTasks.size === 1 ? "" : "s"}?\nThis action cannot be undone.`,
      onConfirm: async () => {
        try {
          const taskIds = Array.from(selectedTasks);
          await invoke("delete_tasks", { taskIds });
          await loadTasks(); // Refresh list
          setConfirmDialog(prev => ({ ...prev, isOpen: false }));
        } catch (error) {
          console.error("Failed to delete tasks:", error);
          setConfirmDialog(prev => ({ ...prev, isOpen: false }));
          // Show error in a new dialog
          setConfirmDialog({
            isOpen: true,
            title: "Error",
            message: `Failed to delete tasks: ${error}`,
            onConfirm: () => setConfirmDialog(prev => ({ ...prev, isOpen: false })),
          });
        }
      },
    });
  };

  const toggleTaskSelection = (taskId: string) => {
    setSelectedTasks((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(taskId)) {
        newSet.delete(taskId);
      } else {
        newSet.add(taskId);
      }
      return newSet;
    });
  };

  const navigateTask = (direction: 'next' | 'prev') => {
    if (!selectedTask) return;

    const currentIndex = tasks.findIndex(t => t.id === selectedTask.id);
    if (currentIndex === -1) return;

    const newIndex = direction === 'next' ? currentIndex + 1 : currentIndex - 1;
    if (newIndex >= 0 && newIndex < tasks.length) {
      setSelectedTask(tasks[newIndex]);
    }
  };

  const toggleViewMode = () => {
    const newMode: ViewMode = viewMode === 'normal' ? 'compact' : 'normal';
    setViewMode(newMode);
    localStorage.setItem(STORAGE_KEYS.TASK_VIEW_MODE, newMode);
    setVisibleTaskCount((newMode === "compact" ? TASKS_PER_PAGE_COMPACT : TASKS_PER_PAGE_NORMAL) * 2);
  };

  const pendingCount = allTasks.filter((t) => t.status === "pending").length;
  const doneCount = allTasks.filter((t) => t.status === "done").length;
  const todayCount = allTasks.filter((t) => t.status !== "done" && isToday(t.due_date)).length;
  const overdueCount = allTasks.filter((t) => isOverdue(t)).length;
  const remainingTaskCount = Math.max(sortedTasks.length - tasks.length, 0);
  const filterOptions: Array<{
    value: FilterType;
    label: string;
    count: number;
    tone: "default" | "info" | "error";
  }> = [
    { value: "all", label: "All", count: allTasks.length, tone: "default" },
    { value: "pending", label: "Open", count: pendingCount, tone: "default" },
    ...(todayCount > 0
      ? [{ value: "today" as const, label: "Today", count: todayCount, tone: "info" as const }]
      : []),
    ...(overdueCount > 0
      ? [{ value: "overdue" as const, label: "Overdue", count: overdueCount, tone: "error" as const }]
      : []),
    { value: "done", label: "Done", count: doneCount, tone: "default" },
  ];

  return (
    <div className="card relative flex h-[calc(100vh-8rem)] flex-col overflow-hidden border-border/70 px-4 py-4 shadow-[0_18px_48px_rgba(0,0,0,0.22)] sm:px-5">
      <div className="flex-shrink-0 border-b border-border-subtle/80 pb-4">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-lg font-semibold tracking-tight text-text-primary">Tasks</h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {bulkSelectMode && selectedTasks.size > 0 && (
                <button
                  onClick={deleteSelectedTasks}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-error/30 bg-error/10 px-3 py-2 text-sm text-error transition-colors hover:bg-error/15"
                >
                  <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24">
                    <path d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                  </svg>
                  Delete ({selectedTasks.size})
                </button>
              )}
              <button
                onClick={() => setShowTaskForm(true)}
                className="btn-primary flex items-center gap-2 px-3 py-2 text-sm"
                title="Create new task (press 'n')"
              >
                <svg
                  className="h-4 w-4"
                  fill="none"
                  stroke="currentColor"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  viewBox="0 0 24 24"
                >
                  <path d="M12 4v16m8-8H4" />
                </svg>
                New task
              </button>
              <div className="flex items-center gap-0.5 rounded-lg border border-border-subtle bg-bg-tertiary/80 p-0.5">
                <button
                  onClick={() => {
                    setBulkSelectMode(!bulkSelectMode);
                    setSelectedTasks(new Set());
                  }}
                  className={`rounded-md p-2 text-text-secondary transition-colors hover:bg-bg-secondary hover:text-text-primary ${bulkSelectMode ? "bg-accent/10 text-accent" : ""}`}
                  title={bulkSelectMode ? "Cancel selection" : "Select multiple"}
                >
                  <svg
                    className="h-4 w-4"
                    fill="none"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2"
                    viewBox="0 0 24 24"
                  >
                    <path d="M8 6h12M8 12h12M8 18h12" />
                    <path d="M4 6h.01M4 12h.01M4 18h.01" strokeWidth="3" />
                  </svg>
                </button>
                <button
                  onClick={toggleViewMode}
                  className={`rounded-md p-2 text-text-secondary transition-colors hover:bg-bg-secondary hover:text-text-primary ${viewMode === "compact" ? "bg-accent/10 text-accent" : ""}`}
                  title={viewMode === "compact" ? "Switch to normal view" : "Switch to compact view"}
                >
                  {viewMode === "compact" ? (
                    <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24">
                      <path d="M4 6h16M4 12h16M4 18h16" />
                    </svg>
                  ) : (
                    <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24">
                      <path d="M4 6h16M4 10h16M4 14h16M4 18h16" />
                    </svg>
                  )}
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {filterOptions.map((option) => {
                const active = filter === option.value;
                const baseClasses =
                  "inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors";
                const variantClasses =
                  option.tone === "error"
                    ? active
                      ? "border-error/40 bg-error/10 text-error"
                      : "border-transparent bg-bg-tertiary text-error/80 hover:text-error"
                    : option.tone === "info"
                      ? active
                        ? "border-info/40 bg-info/10 text-info"
                        : "border-transparent bg-bg-tertiary text-info/80 hover:text-info"
                      : active
                        ? "border-border-emphasis bg-surface text-text-primary"
                        : "border-transparent bg-bg-tertiary text-text-secondary hover:text-text-primary";

                return (
                  <button
                    key={option.value}
                    onClick={() => setFilter(option.value)}
                    className={`${baseClasses} ${variantClasses}`}
                  >
                    <span>{option.label}</span>
                    <span className="rounded-full bg-black/20 px-1.5 py-0.5 text-[10px] text-inherit">{option.count}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-xs text-text-tertiary">
                <span>Sort</span>
                <DropdownSelect
                  value={sortBy}
                  onChange={(nextValue) => setSortBy(nextValue as SortType)}
                  options={SORT_OPTIONS}
                  ariaLabel="Sort tasks"
                  className="min-w-[9rem]"
                  buttonClassName="py-1.5 text-xs"
                  menuClassName="min-w-[11rem]"
                  align="right"
                />
              </label>
            </div>
          </div>
        </div>
      </div>

      <div
        className="flex-1 overflow-y-auto py-4"
        onScroll={(event) => {
          if (!hasMoreTasks) {
            return;
          }

          const target = event.currentTarget;
          const remainingScroll = target.scrollHeight - target.scrollTop - target.clientHeight;

          if (remainingScroll < 160) {
            setVisibleTaskCount((prev) => Math.min(prev + taskBatchSize, sortedTasks.length));
          }
        }}
      >
        {loading ? (
          <div className="empty-state">
            <div className="animate-pulse">Loading tasks...</div>
          </div>
        ) : tasks.length === 0 ? (
          <div className="empty-state">
            <p className="empty-state-title">No tasks here</p>
            <p className="empty-state-description">
              {filter === "pending"
                ? "Capture a screenshot or press N to add a task manually."
                : filter === "done"
                  ? "Nothing has been completed yet."
                  : "Try another filter or add a new task."}
            </p>
            <div className="mx-auto mt-6 grid max-w-sm grid-cols-2 gap-3 text-left text-[11px] text-text-tertiary">
              <div className="flex items-center gap-2">
                <kbd className="rounded border border-border-subtle bg-bg-tertiary px-2 py-1 font-mono text-[10px]">N</kbd>
                <span>New task</span>
              </div>
              <div className="flex items-center gap-2">
                <kbd className="rounded border border-border-subtle bg-bg-tertiary px-2 py-1 font-mono text-[10px]">↑/↓</kbd>
                <span>Navigate</span>
              </div>
              <div className="flex items-center gap-2">
                <kbd className="rounded border border-border-subtle bg-bg-tertiary px-2 py-1 font-mono text-[10px]">D</kbd>
                <span>Complete</span>
              </div>
              <div className="flex items-center gap-2">
                <kbd className="rounded border border-border-subtle bg-bg-tertiary px-2 py-1 font-mono text-[10px]">Enter</kbd>
                <span>Open</span>
              </div>
            </div>
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border border-border-subtle/80 bg-bg-primary/35">
            {tasks.map((task, index) => {
              const taskOverdue = isOverdue(task);
              const taskToday = isToday(task.due_date) && task.status !== "done";
              const isFocused = focusedTaskIndex === index;
              const isCompleting = completingTaskIds.has(task.id);
              const isSelected = selectedTasks.has(task.id);
              const priorityBadge = task.priority > 0 ? getPriorityBadge(task.priority) : null;
              const dueLabel =
                task.due_date && !taskOverdue && !taskToday
                  ? `Due ${formatLocalDate(task.due_date, { month: "short", day: "numeric" })}`
                  : null;
              const createdLabel =
                task.status === "done" && task.completed_at
                  ? `Done ${formatHumanFriendlyDate(task.completed_at)}`
                  : `Added ${formatHumanFriendlyDate(task.created_at)}`;

              return (
                <div
                  key={task.id}
                  ref={(el) => {
                    if (el) {
                      taskRefs.current.set(index, el);
                    } else {
                      taskRefs.current.delete(index);
                    }
                  }}
                  className={`group relative transition-colors duration-150 ${
                    index < tasks.length - 1 ? "border-b border-border-subtle/80" : ""
                  } ${
                    task.status === "done" ? "opacity-75" : ""
                  } ${
                    isSelected
                      ? "bg-accent/10"
                      : isFocused
                        ? "bg-surface/80"
                        : "hover:bg-surface/55"
                  } ${isCompleting ? "animate-task-complete-smooth" : ""}`}
                  onClick={() => {
                    setFocusedTaskIndex(index);
                    if (bulkSelectMode) {
                      toggleTaskSelection(task.id);
                      return;
                    }
                    setSelectedTask(task);
                  }}
                  onMouseEnter={() => setFocusedTaskIndex(index)}
                >
                  <div className={`flex items-start gap-3 px-3 ${viewMode === "compact" ? "py-2.5" : "py-3.5"}`}>
                    {bulkSelectMode ? (
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleTaskSelection(task.id)}
                        onClick={(e) => e.stopPropagation()}
                        className="mt-1 h-4 w-4"
                      />
                    ) : (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleTask(task.id, task.status);
                        }}
                        className={`mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full border transition-all ${
                          task.status === "done"
                            ? "border-success bg-success text-white"
                            : "border-border-emphasis hover:border-accent"
                        }`}
                        title={task.status === "done" ? "Mark as open" : "Mark as done"}
                      >
                        {task.status === "done" && (
                          <svg
                            className={`h-3 w-3 ${isCompleting ? "animate-checkmark-pop" : ""}`}
                            fill="none"
                            stroke="currentColor"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth="2"
                            viewBox="0 0 24 24"
                          >
                            <path d="M5 13l4 4L19 7" />
                          </svg>
                        )}
                      </button>
                    )}

                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0 flex-1">
                          <h3
                            className={`truncate text-sm font-medium text-text-primary ${
                              task.status === "done" ? "line-through text-text-tertiary" : ""
                            }`}
                          >
                            {task.title}
                          </h3>

                          {viewMode === "normal" && task.description && (
                            <p className="mt-1 truncate-2 text-sm leading-6 text-text-secondary">
                              {linkifyText(task.description)}
                            </p>
                          )}

                          <div
                            className={`mt-2 flex flex-wrap items-center gap-1.5 text-xs text-text-tertiary ${
                              viewMode === "compact" ? "text-[11px]" : ""
                            }`}
                          >
                            {priorityBadge && (
                              <span className={`rounded-full px-2 py-0.5 font-medium ${priorityBadge.className}`}>
                                {priorityBadge.text}
                              </span>
                            )}

                            {task.category && (() => {
                              const categoryObj = getCategoryByName(categories, task.category);
                              return (
                                <span
                                  className="rounded-full px-2 py-0.5 font-medium capitalize"
                                  style={getCategoryStyles(categoryObj)}
                                >
                                  {task.category}
                                </span>
                              );
                            })()}

                            {taskOverdue && (
                              <span className="rounded-full border border-error/30 bg-error/10 px-2 py-0.5 font-medium text-error">
                                Overdue
                              </span>
                            )}

                            {taskToday && !taskOverdue && (
                              <span className="rounded-full border border-info/30 bg-info/10 px-2 py-0.5 font-medium text-info">
                                Today
                              </span>
                            )}

                            {dueLabel && (
                              <span className="rounded-full border border-border-subtle bg-bg-tertiary px-2 py-0.5">
                                {dueLabel}
                              </span>
                            )}

                            {task.reminder_at && !task.reminder_sent && (
                              <span className="rounded-full border border-accent/25 bg-accent/10 px-2 py-0.5 text-accent">
                                Reminder {formatReminderDisplay(task.reminder_at)}
                              </span>
                            )}

                            {task.ai_extracted && viewMode === "normal" && (
                              <span className="rounded-full border border-border-subtle bg-bg-tertiary px-2 py-0.5">
                                AI
                              </span>
                            )}

                            {task.screenshot_id && viewMode === "normal" && (
                              <span className="rounded-full border border-border-subtle bg-bg-tertiary px-2 py-0.5">
                                Capture
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-shrink-0 flex-col items-end gap-2">
                          <span className="text-[11px] text-text-tertiary">{createdLabel}</span>

                          {!bulkSelectMode && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setConfirmDialog({
                                  isOpen: true,
                                  title: "Delete Task",
                                  message: `Are you sure you want to delete "${task.title}"?\nThis action cannot be undone.`,
                                  onConfirm: () => {
                                    deleteTask(task.id);
                                    setConfirmDialog(prev => ({ ...prev, isOpen: false }));
                                  },
                                });
                              }}
                              className={`rounded-md p-1 text-error/70 transition-all hover:bg-error/10 hover:text-error ${
                                isFocused ? "opacity-100" : "opacity-0 group-hover:opacity-100"
                              }`}
                              title="Delete task (Del)"
                            >
                              <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24">
                                <path d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                              </svg>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {!loading && tasks.length > 0 && hasMoreTasks && (
        <div className="flex-shrink-0 border-t border-border-subtle/80 pt-3 text-center">
          <span className="text-xs text-text-tertiary">
            {remainingTaskCount} more task{remainingTaskCount === 1 ? "" : "s"} load as you scroll
          </span>
        </div>
      )}

      {selectedTask && (
        <Suspense fallback={<ModalLoadingFallback />}>
          <UnifiedDetail
            task={selectedTask}
            onClose={() => setSelectedTask(null)}
            onNext={() => navigateTask('next')}
            onPrev={() => navigateTask('prev')}
            hasNext={tasks.findIndex(t => t.id === selectedTask.id) < tasks.length - 1}
            hasPrev={tasks.findIndex(t => t.id === selectedTask.id) > 0}
          />
        </Suspense>
      )}

      {showTaskForm && (
        <Suspense fallback={<ModalLoadingFallback />}>
          <TaskForm
            onClose={() => setShowTaskForm(false)}
            onSuccess={loadTasks}
          />
        </Suspense>
      )}

      {/* Confirm Dialog */}
      <ConfirmDialog
        isOpen={confirmDialog.isOpen}
        title={confirmDialog.title}
        message={confirmDialog.message}
        confirmText={confirmDialog.title === "Error" ? "OK" : "Delete"}
        cancelText="Cancel"
        onConfirm={confirmDialog.onConfirm}
        onCancel={() => setConfirmDialog(prev => ({ ...prev, isOpen: false }))}
        variant={confirmDialog.title === "Error" ? "warning" : "danger"}
        type={confirmDialog.title === "Error" ? "alert" : "confirm"}
      />
    </div>
  );
}
