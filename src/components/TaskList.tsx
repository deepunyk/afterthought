import { Suspense, lazy, useEffect, useState, useCallback, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import ConfirmDialog from "./ConfirmDialog";
import ModalLoadingFallback from "./ModalLoadingFallback";
import { linkifyText } from "../utils/linkify";
import { formatHumanFriendlyDate, formatLocalDateTime } from "../utils/dateUtils";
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

export default function TaskList() {
  const [allTasks, setAllTasks] = useState<Task[]>([]); // For accurate counts
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<FilterType>("pending");
  const [sortBy, setSortBy] = useState<SortType>("created");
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
  const [showTasksTooltip, setShowTasksTooltip] = useState(false);
  const [showTaskForm, setShowTaskForm] = useState(false);
  const [categories, setCategories] = useState<CustomCategory[]>([]);
  const [focusedTaskIndex, setFocusedTaskIndex] = useState<number>(-1);
  const [hoveredTaskId, setHoveredTaskId] = useState<string | null>(null);
  const [completingTaskIds, setCompletingTaskIds] = useState<Set<string>>(new Set());
  const [checkboxTooltipId, setCheckboxTooltipId] = useState<string | null>(null);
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

  return (
    <div className="card relative flex flex-col h-[calc(100vh-8rem)] overflow-hidden border-border/80 shadow-[0_24px_80px_rgba(0,0,0,0.28)]">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[6.5rem] bg-[radial-gradient(circle_at_top_left,rgba(99,102,241,0.12),transparent_73%)]" />

      {/* Header - Sticky */}
      <div className="relative flex-shrink-0 pb-2">
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-semibold text-text-primary">Tasks</h2>
                <div
                  className="relative"
                  onMouseEnter={() => setShowTasksTooltip(true)}
                  onMouseLeave={() => setShowTasksTooltip(false)}
                >
                  <svg
                    className="w-4 h-4 text-text-tertiary cursor-help hover:text-text-secondary transition-colors"
                    fill="currentColor"
                    viewBox="0 0 20 20"
                  >
                    <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clipRule="evenodd" />
                  </svg>
                  {showTasksTooltip && (
                    <div className="absolute left-0 top-6 z-50 w-64 p-3 bg-bg-elevated border border-border-subtle rounded-lg shadow-lg text-xs text-text-secondary leading-relaxed">
                      Action items automatically extracted from your images, or create your own manually. Set priorities, due dates, and reminders. Click any task to edit or view the original image.
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {bulkSelectMode && selectedTasks.size > 0 && (
                <button
                  onClick={deleteSelectedTasks}
                  className="flex items-center gap-1.5 rounded-lg border border-error/30 bg-error/10 px-2.5 py-1.5 text-sm text-error transition-all hover:bg-error/15"
                >
                  <svg className="w-4 h-4" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                    <path d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                  </svg>
                  Delete ({selectedTasks.size})
                </button>
              )}
              <button
                onClick={() => setShowTaskForm(true)}
                className="btn-primary flex items-center gap-2 px-3 py-1.5 text-sm"
                title="Create new task (press 'n')"
              >
                <svg
                  className="w-4 h-4"
                  fill="none"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path d="M12 4v16m8-8H4"></path>
                </svg>
                New Task
              </button>
              <div className="flex items-center gap-0.5 rounded-lg border border-border-subtle bg-bg-tertiary p-0.5">
                <button
                  onClick={() => {
                    setBulkSelectMode(!bulkSelectMode);
                    setSelectedTasks(new Set());
                  }}
                  className={`p-1.5 text-text-secondary hover:text-text-primary hover:bg-bg-secondary rounded-md transition-all ${bulkSelectMode ? 'bg-accent/10 text-accent' : ''}`}
                  title={bulkSelectMode ? "Cancel selection" : "Select multiple"}
                >
                  <svg
                    className="w-4 h-4"
                    fill="none"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path d="M8 6h12M8 12h12M8 18h12" />
                    <path d="M4 6h.01M4 12h.01M4 18h.01" strokeWidth="3" />
                  </svg>
                </button>
                <button
                  onClick={toggleViewMode}
                  className={`p-1.5 text-text-secondary hover:text-text-primary hover:bg-bg-secondary rounded-md transition-all ${viewMode === 'compact' ? 'bg-accent/10 text-accent' : ''}`}
                  title={viewMode === 'compact' ? "Switch to normal view" : "Switch to compact view"}
                >
                  {viewMode === 'compact' ? (
                    <svg className="w-4 h-4" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                      <path d="M4 6h16M4 12h16M4 18h16"></path>
                    </svg>
                  ) : (
                    <svg className="w-4 h-4" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                      <path d="M4 6h16M4 10h16M4 14h16M4 18h16"></path>
                    </svg>
                  )}
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              <button
                onClick={() => setFilter("all")}
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-all ${
                  filter === "all"
                    ? "bg-surface text-text-primary"
                    : "bg-bg-tertiary text-text-tertiary hover:text-text-secondary"
                }`}
              >
                <span>All</span>
                <span className="rounded-full bg-black/20 px-1.5 py-0.5 text-[10px] text-inherit">{allTasks.length}</span>
              </button>
              <button
                onClick={() => setFilter("pending")}
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-all ${
                  filter === "pending"
                    ? "bg-surface text-text-primary"
                    : "bg-bg-tertiary text-text-tertiary hover:text-text-secondary"
                }`}
              >
                <span>Pending</span>
                <span className="rounded-full bg-black/20 px-1.5 py-0.5 text-[10px] text-inherit">{pendingCount}</span>
              </button>
              {todayCount > 0 && (
                <button
                  onClick={() => setFilter("today")}
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-all ${
                    filter === "today"
                      ? "bg-info/15 text-info"
                      : "bg-bg-tertiary text-info/80 hover:text-info"
                  }`}
                >
                  <span>Today</span>
                  <span className="rounded-full bg-black/20 px-1.5 py-0.5 text-[10px] text-inherit">{todayCount}</span>
                </button>
              )}
              {overdueCount > 0 && (
                <button
                  onClick={() => setFilter("overdue")}
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-all ${
                    filter === "overdue"
                      ? "bg-error/15 text-error"
                      : "bg-bg-tertiary text-error/80 hover:text-error"
                  }`}
                >
                  <span>Overdue</span>
                  <span className="rounded-full bg-black/20 px-1.5 py-0.5 text-[10px] text-inherit">{overdueCount}</span>
                </button>
              )}
              <button
                onClick={() => setFilter("done")}
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-all ${
                  filter === "done"
                    ? "bg-surface text-text-primary"
                    : "bg-bg-tertiary text-text-tertiary hover:text-text-secondary"
                }`}
              >
                <span>Done</span>
                <span className="rounded-full bg-black/20 px-1.5 py-0.5 text-[10px] text-inherit">{doneCount}</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-0.5 rounded-lg border border-border-subtle bg-bg-tertiary p-0.5 text-xs">
                <span className="px-1.5 text-text-tertiary">Sort</span>
                <button
                  onClick={() => setSortBy("created")}
                  className={`rounded-md px-2 py-1 transition-all ${
                    sortBy === "created"
                      ? "bg-accent/10 text-accent"
                      : "text-text-tertiary hover:text-text-primary"
                  }`}
                >
                  Recent
                </button>
                <button
                  onClick={() => setSortBy("priority")}
                  className={`rounded-md px-2 py-1 transition-all ${
                    sortBy === "priority"
                      ? "bg-accent/10 text-accent"
                      : "text-text-tertiary hover:text-text-primary"
                  }`}
                >
                  Priority
                </button>
                <button
                  onClick={() => setSortBy("due_date")}
                  className={`rounded-md px-2 py-1 transition-all ${
                    sortBy === "due_date"
                      ? "bg-accent/10 text-accent"
                      : "text-text-tertiary hover:text-text-primary"
                  }`}
                >
                  Due
                </button>
                <button
                  onClick={() => setSortBy("reminder")}
                  className={`rounded-md px-2 py-1 transition-all ${
                    sortBy === "reminder"
                      ? "bg-accent/10 text-accent"
                      : "text-text-tertiary hover:text-text-primary"
                  }`}
                >
                  Reminder
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Task List - Scrollable */}
      <div
        className="flex-1 overflow-y-auto px-0.5 py-2"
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
            <p className="empty-state-title">No tasks yet</p>
            <p className="empty-state-description">
              {filter === "pending"
                ? "Process a screenshot with AI to extract tasks"
                : filter === "done"
                ? "No completed tasks yet"
                : "No tasks in the system"}
            </p>
            <div className="mt-6 text-xs text-text-tertiary space-y-3 max-w-sm mx-auto">
              <p className="text-sm font-medium text-text-secondary mb-3 text-center">Keyboard Shortcuts</p>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex items-center gap-2">
                  <kbd className="px-2 py-1 bg-bg-tertiary rounded border border-border-subtle font-mono text-[10px]">N</kbd>
                  <span className="text-[11px]">New task</span>
                </div>
                <div className="flex items-center gap-2">
                  <kbd className="px-2 py-1 bg-bg-tertiary rounded border border-border-subtle font-mono text-[10px]">↑/↓</kbd>
                  <span className="text-[11px]">Navigate</span>
                </div>
                <div className="flex items-center gap-2">
                  <kbd className="px-2 py-1 bg-bg-tertiary rounded border border-border-subtle font-mono text-[10px]">D</kbd>
                  <span className="text-[11px]">Complete</span>
                </div>
                <div className="flex items-center gap-2">
                  <kbd className="px-2 py-1 bg-bg-tertiary rounded border border-border-subtle font-mono text-[10px]">Enter</kbd>
                  <span className="text-[11px]">Open</span>
                </div>
                <div className="flex items-center gap-2">
                  <kbd className="px-2 py-1 bg-bg-tertiary rounded border border-border-subtle font-mono text-[10px]">Del</kbd>
                  <span className="text-[11px]">Delete</span>
                </div>
                <div className="flex items-center gap-2">
                  <kbd className="px-2 py-1 bg-bg-tertiary rounded border border-border-subtle font-mono text-[10px]">Ctrl+K</kbd>
                  <span className="text-[11px]">Search</span>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className={viewMode === 'compact' ? 'space-y-2 px-0.5' : 'space-y-3 px-0.5'}>
            {tasks.map((task, index) => {
              const taskOverdue = isOverdue(task);
              const taskToday = isToday(task.due_date) && task.status !== "done";
              const isFocused = focusedTaskIndex === index;
              const isCompleting = completingTaskIds.has(task.id);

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
                className={`group border rounded-lg ${viewMode === 'compact' ? 'p-2.5' : 'p-4'} hover:bg-surface-hover transition-all duration-200 cursor-pointer ${
                  task.status === "done" ? "border-border-subtle opacity-75" :
                  taskOverdue ? "border-error/40 bg-error/5" :
                  taskToday ? "border-info/40 bg-info/5" :
                  "border-border-subtle"
                } ${selectedTasks.has(task.id) ? 'bg-accent/5 border-accent' : ''}
                  ${isFocused ? 'ring-1 ring-accent/50 border-accent/50' : ''}
                  ${isCompleting ? 'animate-task-complete-smooth' : ''}`}
                onClick={() => {
                  if (!bulkSelectMode) {
                    setFocusedTaskIndex(index);
                    setSelectedTask(task);
                  }
                }}
                onMouseEnter={() => {
                  setHoveredTaskId(task.id);
                  setFocusedTaskIndex(index);
                }}
                onMouseLeave={() => setHoveredTaskId(null)}
                onDoubleClick={() => !bulkSelectMode && setSelectedTask(task)}
              >
                <div className={`flex items-start ${viewMode === 'compact' ? 'gap-2' : 'gap-3'}`}>
                  {/* Selection checkbox (in bulk select mode) */}
                  {bulkSelectMode && (
                    <input
                      type="checkbox"
                      checked={selectedTasks.has(task.id)}
                      onChange={() => toggleTaskSelection(task.id)}
                      onClick={(e) => e.stopPropagation()}
                      className="mt-1 w-4 h-4"
                    />
                  )}

                  {/* Completion Checkbox */}
                  {!bulkSelectMode && (
                    <div className="relative">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleTask(task.id, task.status);
                        }}
                        onMouseEnter={() => setCheckboxTooltipId(task.id)}
                        onMouseLeave={() => setCheckboxTooltipId(null)}
                        className={`${viewMode === 'compact' ? 'mt-0.5 w-4 h-4' : 'mt-1 w-5 h-5'} flex-shrink-0 rounded border-2 flex items-center justify-center transition-all ${
                          task.status === "done"
                            ? "bg-success border-success"
                            : "border-border-emphasis hover:border-accent"
                        }`}
                      >
                        {task.status === "done" && (
                          <svg
                            className={`${viewMode === 'compact' ? 'w-2.5 h-2.5' : 'w-3 h-3'} text-white ${isCompleting ? 'animate-checkmark-pop' : ''}`}
                            fill="none"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth="2"
                            viewBox="0 0 24 24"
                            stroke="currentColor"
                          >
                            <path d="M5 13l4 4L19 7"></path>
                          </svg>
                        )}
                      </button>
                      {checkboxTooltipId === task.id && (
                        <div className="absolute left-0 top-8 z-50 px-2 py-1 bg-bg-elevated border border-border-subtle rounded shadow-lg text-xs text-text-secondary">
                          <div className="whitespace-nowrap">{task.status === "done" ? "Mark as pending" : "Mark as done"}</div>
                          <div className="text-[10px] text-text-tertiary mt-0.5">Press <kbd className="px-1 py-0.5 bg-bg-tertiary rounded border border-border-subtle font-mono">D</kbd></div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Task Content */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        <h3
                          className={`${viewMode === 'compact' ? 'text-sm font-medium' : 'font-medium'} text-text-primary ${
                            task.status === "done" ? "line-through text-text-tertiary" : ""
                          }`}
                        >
                          {task.title}
                        </h3>
                      </div>

                      <div className="flex items-center gap-2">
                        {/* Priority Badge */}
                        {task.priority > 0 && (
                          <span
                            className={`${viewMode === 'compact' ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-xs'} rounded flex-shrink-0 font-medium ${
                              getPriorityBadge(task.priority).className
                            }`}
                          >
                            {getPriorityBadge(task.priority).text}
                          </span>
                        )}

                        {/* Delete Button (visible on hover) */}
                        {hoveredTaskId === task.id && !bulkSelectMode && (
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
                            className="p-1 text-error/70 hover:text-error hover:bg-error/10 rounded transition-all opacity-0 group-hover:opacity-100"
                            title="Delete task (Del)"
                          >
                            <svg className="w-4 h-4" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                              <path d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"></path>
                            </svg>
                          </button>
                        )}

                      </div>
                    </div>

                    {viewMode === 'normal' && task.description && (
                      <p className="text-sm text-text-secondary mt-1 line-clamp-2">{linkifyText(task.description)}</p>
                    )}

                    {/* Metadata */}
                    <div className={`flex items-center ${viewMode === 'compact' ? 'gap-1.5 mt-1 text-[10px]' : 'gap-2 mt-2 text-xs'} text-text-tertiary flex-wrap`}>
                      {task.category && (() => {
                        const categoryObj = getCategoryByName(categories, task.category);
                        const styles = getCategoryStyles(categoryObj);
                        return (
                          <span
                            className={`${viewMode === 'compact' ? 'text-[10px] px-1.5 py-0.5' : 'text-xs px-2 py-0.5'} rounded capitalize font-medium`}
                            style={styles}
                          >
                            {task.category}
                          </span>
                        );
                      })()}

                      {taskOverdue && (
                        <span className={`flex items-center gap-1 ${viewMode === 'compact' ? 'px-1.5 py-0.5' : 'px-2 py-0.5'} bg-error/10 text-error rounded border border-error/30 font-medium`} title="Overdue!">
                          ⚠️ {viewMode === 'normal' && 'Overdue'}
                        </span>
                      )}

                      {taskToday && !taskOverdue && (
                        <span className={`flex items-center gap-1 ${viewMode === 'compact' ? 'px-1.5 py-0.5' : 'px-2 py-0.5'} bg-info/10 text-info rounded border border-info/30 font-medium`} title="Due today">
                          📅 {viewMode === 'normal' && 'Today'}
                        </span>
                      )}

                      {task.reminder_at && !task.reminder_sent && !taskOverdue && !taskToday && (
                        <span className={`flex items-center gap-1 ${viewMode === 'compact' ? 'px-1.5 py-0.5' : 'px-2 py-0.5'} bg-accent/10 text-accent rounded border border-accent/30`} title={`Reminder: ${formatLocalDateTime(task.reminder_at)}`}>
                          <span>🔔</span>
                          <span className="font-medium">{formatReminderDisplay(task.reminder_at)}</span>
                        </span>
                      )}

                      <span className="ml-auto">
                        {formatHumanFriendlyDate(task.created_at)}
                      </span>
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
        <div className="flex-shrink-0 border-t border-border-subtle pt-3 text-center">
          <span className="text-xs text-text-tertiary">
            {remainingTaskCount} more task{remainingTaskCount === 1 ? "" : "s"} load as you scroll
          </span>
        </div>
      )}

      {/* Unified Detail Modal - with inline editing */}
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

      {/* Task Form Modal - for creating new tasks only */}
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
