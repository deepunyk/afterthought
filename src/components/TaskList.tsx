import { useEffect, useState, useCallback } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import UnifiedDetail from "./UnifiedDetail";
import TaskForm from "./TaskForm";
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

export default function TaskList() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [allTasks, setAllTasks] = useState<Task[]>([]); // For accurate counts
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"all" | "pending" | "done">("pending");
  const [selectedTasks, setSelectedTasks] = useState<Set<string>>(new Set());
  const [bulkSelectMode, setBulkSelectMode] = useState(false);
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalTasks, setTotalTasks] = useState(0);
  const tasksPerPage = 5;
  const [showTasksTooltip, setShowTasksTooltip] = useState(false);
  const [showTaskForm, setShowTaskForm] = useState(false);
  const [categories, setCategories] = useState<CustomCategory[]>([]);

  const loadTasks = useCallback(async () => {
    setLoading(true);
    try {
      const statusFilter = filter === "all" ? null : filter;
      const offset = (currentPage - 1) * tasksPerPage;

      const result = await invoke<Task[]>("get_tasks", {
        status: statusFilter,
        limit: tasksPerPage,
        offset: offset,
      });
      setTasks(result);

      // Also load all tasks for accurate counts and total
      const allResult = await invoke<Task[]>("get_tasks", {
        status: null,
        limit: 10000,
        offset: 0,
      });
      setAllTasks(allResult);

      // Get filtered count for pagination
      const filteredResult = await invoke<Task[]>("get_tasks", {
        status: statusFilter,
        limit: 10000,
        offset: 0,
      });
      setTotalTasks(filteredResult.length);
    } catch (error) {
      console.error("Failed to load tasks:", error);
    } finally {
      setLoading(false);
    }
  }, [filter, currentPage]);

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

  // Keyboard shortcut for creating new task
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't trigger if user is typing in an input/textarea
      const isTyping = (e.target as HTMLElement)?.tagName === 'INPUT' ||
                       (e.target as HTMLElement)?.tagName === 'TEXTAREA' ||
                       (e.target as HTMLElement)?.tagName === 'SELECT';

      // Press 'n' to create new task
      if (!isTyping && e.key === 'n' && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
        e.preventDefault();
        setShowTaskForm(true);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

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

  const deleteSelectedTasks = async () => {
    if (selectedTasks.size === 0) return;

    if (!confirm(`Delete ${selectedTasks.size} task(s)?`)) return;

    try {
      const taskIds = Array.from(selectedTasks);
      await invoke("delete_tasks", { taskIds });
      await loadTasks(); // Refresh list
    } catch (error) {
      console.error("Failed to delete tasks:", error);
      alert(`Failed to delete tasks: ${error}`);
    }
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

  const pendingCount = allTasks.filter((t) => t.status === "pending").length;
  const doneCount = allTasks.filter((t) => t.status === "done").length;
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
            <p className="text-sm text-text-tertiary mt-1">
              {pendingCount} pending, {doneCount} completed
            </p>
          </div>
          <div className="flex items-center gap-2">
            {bulkSelectMode && selectedTasks.size > 0 && (
              <button
                onClick={deleteSelectedTasks}
                className="btn-ghost text-sm text-error"
              >
                🗑️ Delete ({selectedTasks.size})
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

        {/* Filter Tabs */}
        <div className="flex gap-2 mt-4 p-1 bg-bg-tertiary rounded-lg">
          <button
            onClick={() => setFilter("all")}
            className={`px-4 py-2 text-sm font-medium rounded-md transition-all ${
              filter === "all"
                ? "bg-surface text-text-primary"
                : "text-text-tertiary hover:text-text-secondary"
            }`}
          >
            All
          </button>
          <button
            onClick={() => setFilter("pending")}
            className={`px-4 py-2 text-sm font-medium rounded-md transition-all ${
              filter === "pending"
                ? "bg-surface text-text-primary"
                : "text-text-tertiary hover:text-text-secondary"
            }`}
          >
            Pending ({pendingCount})
          </button>
          <button
            onClick={() => setFilter("done")}
            className={`px-4 py-2 text-sm font-medium rounded-md transition-all ${
              filter === "done"
                ? "bg-surface text-text-primary"
                : "text-text-tertiary hover:text-text-secondary"
            }`}
          >
            Done ({doneCount})
          </button>
        </div>
      </div>

      {/* Task List - Scrollable */}
      <div className="flex-1 overflow-y-auto">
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
            <div className="mt-4 text-xs text-text-tertiary space-y-3">
              <p className="mb-2">Quick tip:</p>
              <div className="flex items-center justify-center gap-2">
                <kbd className="px-2 py-1 bg-bg-tertiary rounded border border-border-subtle font-mono">N</kbd>
                <span>Create new task</span>
              </div>
              <div className="flex items-center justify-center gap-2">
                <kbd className="px-2 py-1 bg-bg-tertiary rounded border border-border-subtle font-mono">Ctrl</kbd>
                <span>+</span>
                <kbd className="px-2 py-1 bg-bg-tertiary rounded border border-border-subtle font-mono">K</kbd>
                <span>Search screenshots</span>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {tasks.map((task) => (
              <div
                key={task.id}
                className={`border rounded-lg p-4 hover:bg-surface-hover transition-colors cursor-pointer ${
                  task.status === "done" ? "border-border-subtle opacity-75" : "border-border-emphasis"
                } ${selectedTasks.has(task.id) ? 'bg-accent/5 border-accent' : ''}`}
                onClick={() => !bulkSelectMode && setSelectedTask(task)}
              >
                <div className="flex items-start gap-3">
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
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleTask(task.id, task.status);
                      }}
                      className={`mt-1 flex-shrink-0 w-5 h-5 rounded border-2 flex items-center justify-center transition-all ${
                        task.status === "done"
                          ? "bg-success border-success"
                          : "border-border-emphasis hover:border-accent"
                      }`}
                    >
                      {task.status === "done" && (
                        <svg
                          className="w-3 h-3 text-white"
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
                  )}

                  {/* Task Content */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <h3
                        className={`font-medium text-text-primary ${
                          task.status === "done" ? "line-through text-text-tertiary" : ""
                        }`}
                      >
                        {task.title}
                      </h3>

                      {/* Priority Badge */}
                      {task.priority > 0 && (
                        <span
                          className={`px-2 py-0.5 text-xs rounded flex-shrink-0 font-medium ${
                            getPriorityBadge(task.priority).className
                          }`}
                        >
                          {getPriorityBadge(task.priority).text}
                        </span>
                      )}
                    </div>

                    {task.description && (
                      <p className="text-sm text-text-secondary mt-1 line-clamp-2">{linkifyText(task.description)}</p>
                    )}

                    {/* Metadata */}
                    <div className="flex items-center gap-2 mt-2 text-xs text-text-tertiary flex-wrap">
                      {task.category && (() => {
                        const categoryObj = getCategoryByName(task.category);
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
                            {task.category}
                          </span>
                        );
                      })()}

                      {task.reminder_at && !task.reminder_sent && (
                        <span className="flex items-center gap-1 px-2 py-0.5 bg-accent/10 text-accent rounded border border-accent/30" title={`Reminder: ${new Date(task.reminder_at).toLocaleString()}`}>
                          <span>🔔</span>
                          <span className="font-medium">{formatReminderDisplay(task.reminder_at)}</span>
                        </span>
                      )}

                      {task.ai_extracted && (
                        <span className="flex items-center gap-1">
                          <span title="Extracted by AI">✨</span>
                        </span>
                      )}

                      <span className="ml-auto">
                        {new Date(task.created_at).toLocaleDateString()}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            ))}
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
    </div>
  );
}
