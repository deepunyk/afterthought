import { useEffect, useState, useCallback, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import UnifiedDetail from "./UnifiedDetail";
import TaskForm from "./TaskForm";
import ConfirmDialog from "./ConfirmDialog";
import { linkifyText } from "../utils/linkify";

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

type FilterType = "all" | "pending" | "done" | "today" | "overdue";
type SortType = "created" | "priority" | "due_date" | "reminder";

export default function TaskList() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [allTasks, setAllTasks] = useState<Task[]>([]); // For accurate counts
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<FilterType>("pending");
  const [sortBy, setSortBy] = useState<SortType>("created");
  const [selectedTasks, setSelectedTasks] = useState<Set<string>>(new Set());
  const [bulkSelectMode, setBulkSelectMode] = useState(false);
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalTasks, setTotalTasks] = useState(0);
  const [viewMode, setViewMode] = useState<'normal' | 'compact'>(() => {
    const saved = localStorage.getItem('taskViewMode');
    return (saved === 'compact' || saved === 'normal') ? saved : 'normal';
  });
  const tasksPerPage = viewMode === 'compact' ? 12 : 5;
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

  const isToday = (dateString: string | null): boolean => {
    if (!dateString) return false;
    const date = new Date(dateString);
    const today = new Date();
    return date.toDateString() === today.toDateString();
  };

  const isOverdue = (task: Task): boolean => {
    if (!task.due_date || task.status === "done") return false;
    const dueDate = new Date(task.due_date);
    const now = new Date();
    return dueDate < now;
  };

  const sortTasks = (tasks: Task[], sortType: SortType): Task[] => {
    const sorted = [...tasks];
    switch (sortType) {
      case "priority":
        sorted.sort((a, b) => b.priority - a.priority);
        break;
      case "due_date":
        sorted.sort((a, b) => {
          if (!a.due_date) return 1;
          if (!b.due_date) return -1;
          return new Date(a.due_date).getTime() - new Date(b.due_date).getTime();
        });
        break;
      case "reminder":
        sorted.sort((a, b) => {
          if (!a.reminder_at) return 1;
          if (!b.reminder_at) return -1;
          return new Date(a.reminder_at).getTime() - new Date(b.reminder_at).getTime();
        });
        break;
      case "created":
      default:
        sorted.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
        break;
    }
    return sorted;
  };

  const filterTasks = (tasks: Task[], filterType: FilterType): Task[] => {
    let filtered = tasks;

    switch (filterType) {
      case "pending":
        filtered = tasks.filter(t => t.status === "pending");
        break;
      case "done":
        filtered = tasks.filter(t => t.status === "done");
        break;
      case "today":
        filtered = tasks.filter(t => t.status !== "done" && isToday(t.due_date));
        break;
      case "overdue":
        filtered = tasks.filter(t => isOverdue(t));
        break;
      case "all":
      default:
        break;
    }

    return filtered;
  };

  const loadTasks = useCallback(async () => {
    setLoading(true);
    try {
      // Load all tasks
      const allResult = await invoke<Task[]>("get_tasks", {
        status: null,
        limit: 10000,
        offset: 0,
      });
      setAllTasks(allResult);

      // Filter and sort tasks
      let filtered = filterTasks(allResult, filter);
      let sorted = sortTasks(filtered, sortBy);

      setTotalTasks(sorted.length);

      // Paginate
      const offset = (currentPage - 1) * tasksPerPage;
      const paginated = sorted.slice(offset, offset + tasksPerPage);
      setTasks(paginated);
    } catch (error) {
      console.error("Failed to load tasks:", error);
    } finally {
      setLoading(false);
    }
  }, [filter, sortBy, currentPage, tasksPerPage]);

  const loadCategories = async () => {
    try {
      const result = await invoke<CustomCategory[]>("get_custom_categories");
      setCategories(result);
    } catch (error) {
      console.error("Failed to load categories:", error);
    }
  };

  const getCategoryByName = (categoryName: string | null): CustomCategory | undefined => {
    if (!categoryName) return undefined;
    return categories.find(cat => cat.name === categoryName);
  };

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  useEffect(() => {
    // Load categories on mount
    loadCategories();
  }, []);

  useEffect(() => {
    // Reset to page 1 when filter changes
    setCurrentPage(1);
  }, [filter]);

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
    console.log("TaskList: Setting up event listeners...");

    // Listen for task/screenshot updates
    const processUnlisten = listen("screenshot-processed", (event) => {
      console.log("TaskList: screenshot-processed event received!", event);
      console.log("TaskList: Current filter:", filter);
      console.log("TaskList: Calling loadTasks...");

      // Reset to page 1 and show pending tasks when new tasks are created
      setCurrentPage(1);
      if (filter !== "pending") {
        setFilter("pending");
      } else {
        loadTasks();
      }
    });

    const deleteUnlisten = listen("task-deleted", () => {
      console.log("TaskList: task-deleted event received");
      loadTasks();
    });

    const bulkDeleteUnlisten = listen("tasks-deleted", () => {
      console.log("TaskList: tasks-deleted event received");
      loadTasks();
      setSelectedTasks(new Set());
      setBulkSelectMode(false);
    });

    // Listen for task updates
    const updateUnlisten = listen("task-updated", () => {
      console.log("TaskList: task-updated event received");
      loadTasks();
    });

    // Listen for task creation
    const createUnlisten = listen("task-created", () => {
      console.log("TaskList: task-created event received");

      // Reset to page 1 and show pending tasks when new tasks are created
      setCurrentPage(1);
      if (filter !== "pending") {
        setFilter("pending");
      } else {
        loadTasks();
      }
    });

    // Listen for when a screenshot detail is opened - refresh tasks then too
    const screenshotDetailUnlisten = listen("screenshot-detail-opened", (event) => {
      console.log("TaskList: screenshot-detail-opened event received!", event);
      loadTasks();
    });

    // Listen for category updates
    const categoriesUnlisten = listen("categories-updated", () => {
      console.log("TaskList: categories-updated event received");
      loadCategories();
    });

    // Listen for data clearing
    const dataClearedUnlisten = listen("data-cleared", () => {
      console.log("TaskList: data-cleared event received");
      // Reset to page 1 and reload tasks
      setCurrentPage(1);
      loadTasks();
      setSelectedTasks(new Set());
      setBulkSelectMode(false);
    });

    return () => {
      console.log("TaskList: Cleaning up event listeners");
      processUnlisten.then((fn) => fn());
      deleteUnlisten.then((fn) => fn());
      bulkDeleteUnlisten.then((fn) => fn());
      updateUnlisten.then((fn) => fn());
      createUnlisten.then((fn) => fn());
      screenshotDetailUnlisten.then((fn) => fn());
      categoriesUnlisten.then((fn) => fn());
      dataClearedUnlisten.then((fn) => fn());
    };
  }, [loadTasks, filter]);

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
      }, 800);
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

    // Handle past reminders
    if (diffMs < 0) {
      const absDiffHours = Math.abs(diffHours);
      const absDiffDays = Math.abs(diffDays);

      if (absDiffHours < 1) {
        return "Now";
      } else if (absDiffHours < 24) {
        return `${absDiffHours}h ago`;
      } else if (absDiffDays === 1) {
        return "Yesterday";
      } else if (absDiffDays < 7) {
        return `${absDiffDays}d ago`;
      } else {
        return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      }
    }

    // Handle future reminders
    if (diffHours < 1) {
      return "Soon";
    } else if (diffHours < 24) {
      return `${diffHours}h`;
    } else if (diffDays === 1) {
      return "Tomorrow";
    } else if (diffDays < 7) {
      return `${diffDays}d`;
    } else {
      return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    }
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
    const newMode = viewMode === 'normal' ? 'compact' : 'normal';
    setViewMode(newMode);
    localStorage.setItem('taskViewMode', newMode);
    // Reset to page 1 when switching view modes
    setCurrentPage(1);
  };

  const pendingCount = allTasks.filter((t) => t.status === "pending").length;
  const doneCount = allTasks.filter((t) => t.status === "done").length;
  const todayCount = allTasks.filter((t) => t.status !== "done" && isToday(t.due_date)).length;
  const overdueCount = allTasks.filter((t) => isOverdue(t)).length;
  const totalPages = Math.ceil(totalTasks / tasksPerPage);

  return (
    <div className="card flex flex-col h-[calc(100vh-12rem)] overflow-hidden">
      {/* Header - Sticky */}
      <div className="flex-shrink-0 pb-4 mb-4 border-b border-border-subtle">
        <div className="flex items-center justify-between">
          <div>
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
                  <div className="absolute left-0 top-6 z-50 w-64 p-2 bg-bg-elevated border border-border-subtle rounded-lg shadow-lg text-xs text-text-secondary">
                    Tasks extracted from your screenshots using AI. Mark them as complete or manage them here.
                  </div>
                )}
              </div>
            </div>
            <div className="flex items-center gap-3 text-sm text-text-tertiary mt-1">
              <span>{pendingCount} pending</span>
              {todayCount > 0 && (
                <>
                  <span>•</span>
                  <span className="text-info">{todayCount} today</span>
                </>
              )}
              {overdueCount > 0 && (
                <>
                  <span>•</span>
                  <span className="text-error">{overdueCount} overdue</span>
                </>
              )}
              {doneCount > 0 && (
                <>
                  <span>•</span>
                  <span className="text-success">{doneCount} completed</span>
                </>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2">
            {bulkSelectMode && selectedTasks.size > 0 && (
              <button
                onClick={deleteSelectedTasks}
                className="flex items-center gap-1.5 px-3 py-1.5 text-sm text-error hover:bg-error/10 rounded-lg transition-all"
              >
                <svg className="w-4 h-4" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                  <path d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
                Delete ({selectedTasks.size})
              </button>
            )}
            <button
              onClick={() => setShowTaskForm(true)}
              className="p-2 text-accent hover:text-accent-hover hover:bg-accent/10 rounded-lg transition-all"
              title="Create new task (press 'n')"
            >
              <svg
                className="w-5 h-5"
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path d="M12 4v16m8-8H4"></path>
              </svg>
            </button>
            <button
              onClick={() => {
                setBulkSelectMode(!bulkSelectMode);
                setSelectedTasks(new Set());
              }}
              className={`p-2 text-text-secondary hover:text-text-primary hover:bg-bg-tertiary rounded-lg transition-all ${bulkSelectMode ? 'bg-accent/10 text-accent' : ''}`}
              title={bulkSelectMode ? "Cancel selection" : "Select multiple"}
            >
              <svg
                className="w-5 h-5"
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4"></path>
              </svg>
            </button>
            <button
              onClick={toggleViewMode}
              className={`p-2 text-text-secondary hover:text-text-primary hover:bg-bg-tertiary rounded-lg transition-all ${viewMode === 'compact' ? 'bg-accent/10 text-accent' : ''}`}
              title={viewMode === 'compact' ? "Switch to normal view" : "Switch to compact view"}
            >
              {viewMode === 'compact' ? (
                <svg className="w-5 h-5" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                  <path d="M4 6h16M4 12h16M4 18h16"></path>
                </svg>
              ) : (
                <svg className="w-5 h-5" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                  <path d="M4 6h16M4 10h16M4 14h16M4 18h16"></path>
                </svg>
              )}
            </button>
            <button
              onClick={loadTasks}
              className="p-2 text-text-secondary hover:text-text-primary hover:bg-bg-tertiary rounded-lg transition-all"
              title="Refresh tasks"
            >
              <svg
                className="w-5 h-5"
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"></path>
              </svg>
            </button>
          </div>
        </div>

        {/* Filter Tabs and Sort */}
        <div className="space-y-2 mt-4">
          <div className="flex gap-2 p-1 bg-bg-tertiary rounded-lg flex-wrap">
            <button
              onClick={() => setFilter("all")}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-all ${
                filter === "all"
                  ? "bg-surface text-text-primary"
                  : "text-text-tertiary hover:text-text-secondary"
              }`}
            >
              All
            </button>
            <button
              onClick={() => setFilter("pending")}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-all ${
                filter === "pending"
                  ? "bg-surface text-text-primary"
                  : "text-text-tertiary hover:text-text-secondary"
              }`}
            >
              Pending ({pendingCount})
            </button>
            {todayCount > 0 && (
              <button
                onClick={() => setFilter("today")}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-all ${
                  filter === "today"
                    ? "bg-surface text-text-primary"
                    : "text-info/60 hover:text-info"
                }`}
              >
                📅 Today ({todayCount})
              </button>
            )}
            {overdueCount > 0 && (
              <button
                onClick={() => setFilter("overdue")}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-all ${
                  filter === "overdue"
                    ? "bg-surface text-text-primary"
                    : "text-error/60 hover:text-error"
                }`}
              >
                ⚠️ Overdue ({overdueCount})
              </button>
            )}
            <button
              onClick={() => setFilter("done")}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-all ${
                filter === "done"
                  ? "bg-surface text-text-primary"
                  : "text-text-tertiary hover:text-text-secondary"
              }`}
            >
              Done ({doneCount})
            </button>
          </div>

          {/* Sort Options */}
          <div className="flex items-center gap-2 text-xs">
            <span className="text-text-tertiary">Sort by:</span>
            <button
              onClick={() => setSortBy("created")}
              className={`px-2 py-1 rounded transition-all ${
                sortBy === "created"
                  ? "bg-accent/10 text-accent"
                  : "text-text-tertiary hover:text-text-primary"
              }`}
            >
              Recent
            </button>
            <button
              onClick={() => setSortBy("priority")}
              className={`px-2 py-1 rounded transition-all ${
                sortBy === "priority"
                  ? "bg-accent/10 text-accent"
                  : "text-text-tertiary hover:text-text-primary"
              }`}
            >
              Priority
            </button>
            <button
              onClick={() => setSortBy("due_date")}
              className={`px-2 py-1 rounded transition-all ${
                sortBy === "due_date"
                  ? "bg-accent/10 text-accent"
                  : "text-text-tertiary hover:text-text-primary"
              }`}
            >
              Due Date
            </button>
            <button
              onClick={() => setSortBy("reminder")}
              className={`px-2 py-1 rounded transition-all ${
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

      {/* Task List - Scrollable */}
      <div className="flex-1 overflow-y-auto px-0.5 py-2">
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
                        const categoryObj = getCategoryByName(task.category);
                        const bgColor = categoryObj?.color || "#6b7280";
                        return (
                          <span
                            className={`${viewMode === 'compact' ? 'text-[10px] px-1.5 py-0.5' : 'text-xs px-2 py-0.5'} rounded capitalize font-medium`}
                            style={{
                              backgroundColor: `${bgColor}20`,
                              color: bgColor,
                              border: `1px solid ${bgColor}40`
                            }}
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
                        <span className={`flex items-center gap-1 ${viewMode === 'compact' ? 'px-1.5 py-0.5' : 'px-2 py-0.5'} bg-accent/10 text-accent rounded border border-accent/30`} title={`Reminder: ${new Date(task.reminder_at).toLocaleString()}`}>
                          <span>🔔</span>
                          <span className="font-medium">{formatReminderDisplay(task.reminder_at)}</span>
                        </span>
                      )}

                      <span className="ml-auto">
                        {new Date(task.created_at).toLocaleDateString()}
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

      {/* Pagination Controls - Sticky */}
      {!loading && tasks.length > 0 && totalPages > 1 && (
        <div className="flex-shrink-0 flex items-center justify-between mt-4 pt-4 border-t border-border-subtle">
            <button
              onClick={() => setCurrentPage(Math.max(1, currentPage - 1))}
              disabled={currentPage === 1}
              className="btn-secondary text-sm disabled:opacity-50 disabled:cursor-not-allowed"
            >
              ← Previous
            </button>
            <span className="text-sm text-text-tertiary">
              Page {currentPage} of {totalPages}
            </span>
            <button
              onClick={() => setCurrentPage(Math.min(totalPages, currentPage + 1))}
              disabled={currentPage === totalPages}
              className="btn-secondary text-sm disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Next →
            </button>
        </div>
      )}

      {/* Unified Detail Modal - with inline editing */}
      {selectedTask && (
        <UnifiedDetail
          task={selectedTask}
          onClose={() => setSelectedTask(null)}
          onNext={() => navigateTask('next')}
          onPrev={() => navigateTask('prev')}
          hasNext={tasks.findIndex(t => t.id === selectedTask.id) < tasks.length - 1}
          hasPrev={tasks.findIndex(t => t.id === selectedTask.id) > 0}
        />
      )}

      {/* Task Form Modal - for creating new tasks only */}
      {showTaskForm && (
        <TaskForm
          onClose={() => setShowTaskForm(false)}
          onSuccess={loadTasks}
        />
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
