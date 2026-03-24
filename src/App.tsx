import { Suspense, lazy, useCallback, useEffect, useEffectEvent, useState } from "react";
import { invoke, convertFileSrc } from "@tauri-apps/api/core";
import { emit } from "@tauri-apps/api/event";
import TaskList from "./components/TaskList";
import NotificationContainer from "./components/NotificationContainer";
import ConfirmDialog from "./components/ConfirmDialog";
import ModalLoadingFallback from "./components/ModalLoadingFallback";
import { getCategoryByName, getCategoryStyles } from "./utils/categoryHelpers";
import { formatLocalDate, formatLocalTime, parseAppDate } from "./utils/dateUtils";
import { isTypingInInput, setupEventListeners, stopEvent } from "./utils/eventHelpers";
import { debugLog } from "./utils/logger";
import {
  Screenshot,
  Task,
  CustomCategory,
  AnalysisResult,
  NotificationData,
  PendingScreenshot,
} from "./types";
import {
  SCREENSHOTS_PER_PAGE,
  DEFAULT_SCREENSHOT_LIMIT,
  DEFAULT_TASK_LIMIT,
  DEFAULT_OFFSET,
  FOCUS_RELOAD_DELAY_MS,
  SCREENSHOT_DETECTION_DELAY_MS,
  MAX_TITLE_LENGTH,
  EVENTS,
} from "./constants";

interface DesktopNotificationPayload {
  kind: "screenshot" | "task";
  screenshotId?: string;
  taskId?: string;
}

const CLOSE_DIALOG = () => {};
const Settings = lazy(() => import("./components/Settings"));
const UnifiedDetail = lazy(() => import("./components/UnifiedDetail"));
const Search = lazy(() => import("./components/Search"));
const KeyboardShortcuts = lazy(() => import("./components/KeyboardShortcuts"));
const PendingScreenshotPrompt = lazy(() => import("./components/PendingScreenshotPrompt"));
const Onboarding = lazy(() => import("./components/Onboarding"));

function formatReminderLabel(reminderAt: string): string {
  const reminderDate = parseAppDate(reminderAt);
  const today = new Date();
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);

  if (reminderDate.toDateString() === today.toDateString()) {
    return `Reminder: Today ${formatLocalTime(reminderAt, { hour: "numeric", minute: "2-digit" })}`;
  }

  if (reminderDate.toDateString() === tomorrow.toDateString()) {
    return `Reminder: Tomorrow ${formatLocalTime(reminderAt, { hour: "numeric", minute: "2-digit" })}`;
  }

  return `Reminder: ${formatLocalDate(reminderAt, { month: "short", day: "numeric" })}`;
}

function buildScreenshotNotificationBody(screenshot: Screenshot, screenshotTasks: Task[]): string {
  if (screenshotTasks.length === 1) {
    const task = screenshotTasks[0];
    const parts = [task.title];

    if (task.reminder_at) {
      parts.push(formatReminderLabel(task.reminder_at));
    }

    if (screenshot.category) {
      parts.push(screenshot.category);
    }

    return parts.join(" • ");
  }

  if (screenshotTasks.length > 1) {
    const firstTask = screenshotTasks[0];
    const tasksWithReminders = screenshotTasks.filter((task) => task.reminder_at).length;
    const taskTitle =
      firstTask.title.length > MAX_TITLE_LENGTH
        ? `${firstTask.title.substring(0, MAX_TITLE_LENGTH)}...`
        : firstTask.title;

    const parts = [`${screenshotTasks.length} tasks created`, `"${taskTitle}"`];

    if (tasksWithReminders > 0) {
      parts.push(`${tasksWithReminders} with reminder${tasksWithReminders > 1 ? "s" : ""}`);
    }

    return parts.join(" • ");
  }

  return screenshot.category ? `Categorized as ${screenshot.category}` : "Image processed";
}

function App() {
  const [allScreenshots, setAllScreenshots] = useState<Screenshot[]>([]); // All screenshots loaded
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [processing, setProcessing] = useState<string | null>(null);
  const [processingResult, setProcessingResult] = useState<AnalysisResult | null>(null);
  const [selectedScreenshot, setSelectedScreenshot] = useState<Screenshot | null>(null);
  const [selectedScreenshotTasks, setSelectedScreenshotTasks] = useState<Task[]>([]);
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);
  const [selectedScreenshots, setSelectedScreenshots] = useState<Set<string>>(new Set());
  const [bulkSelectMode, setBulkSelectMode] = useState(false);
  const [screenshotsPage, setScreenshotsPage] = useState(1);
  const [categories, setCategories] = useState<CustomCategory[]>([]);
  const [notifications, setNotifications] = useState<NotificationData[]>([]);
  const [showVaultTooltip, setShowVaultTooltip] = useState(false);
  const [showVaultWorkspace, setShowVaultWorkspace] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [showKeyboardShortcuts, setShowKeyboardShortcuts] = useState(false);
  const [pendingScreenshot, setPendingScreenshot] = useState<PendingScreenshot | null>(null);
  const [showOnboarding, setShowOnboarding] = useState(false);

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
    onConfirm: CLOSE_DIALOG,
  });

  const addNotification = (notification: Omit<NotificationData, "id" | "timestamp">) => {
    const newNotification: NotificationData = {
      ...notification,
      id: `${Date.now()}-${Math.random()}`,
      timestamp: Date.now(),
    };
    setNotifications((prev) => [...prev, newNotification]);
  };

  const dismissNotification = (id: string) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  };

  const loadScreenshots = useCallback(async () => {
    try {
      const result = await invoke<Screenshot[]>("get_screenshots", {
        limit: DEFAULT_SCREENSHOT_LIMIT,
        offset: DEFAULT_OFFSET,
      });
      setAllScreenshots(result);
      debugLog(`Loaded ${result.length} screenshots`);
    } catch (error) {
      console.error("Failed to load screenshots:", error);
    }
  }, []);

  const loadCategories = useCallback(async () => {
    try {
      const result = await invoke<CustomCategory[]>("get_custom_categories");
      setCategories(result);
    } catch (error) {
      console.error("Failed to load categories:", error);
    }
  }, []);

  const loadAllTasks = useCallback(async () => {
    return invoke<Task[]>("get_tasks", {
      status: null,
      limit: DEFAULT_TASK_LIMIT,
      offset: DEFAULT_OFFSET,
    });
  }, []);

  const findScreenshotById = useCallback(async (screenshotId: string) => {
    const screenshots = await invoke<Screenshot[]>("get_screenshots", {
      limit: DEFAULT_SCREENSHOT_LIMIT,
      offset: DEFAULT_OFFSET,
    });
    return screenshots.find((screenshot) => screenshot.id === screenshotId) ?? null;
  }, []);

  const loadTasksForScreenshot = useCallback(
    async (screenshotId: string) => {
      const allTasks = await loadAllTasks();
      return allTasks.filter((task) => task.screenshot_id === screenshotId);
    },
    [loadAllTasks]
  );

  const closeConfirmDialog = useCallback(() => {
    setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
  }, []);

  const openScreenshotDetail = useCallback(
    async (screenshot: Screenshot) => {
      setSelectedScreenshot(screenshot);

      emit(EVENTS.SCREENSHOT_DETAIL_OPENED, screenshot.id);

      try {
        const screenshotTasks = await loadTasksForScreenshot(screenshot.id);
        setSelectedScreenshotTasks(screenshotTasks);
      } catch (error) {
        console.error("Failed to load tasks:", error);
        setSelectedScreenshotTasks([]);
      }
    },
    [loadTasksForScreenshot]
  );

  const openTaskDetail = useCallback((task: Task) => {
    setSelectedTask(task);
    setSelectedScreenshot(null);
    setSelectedScreenshotTasks([]);
  }, []);

  const handleDesktopNotificationClick = useEffectEvent(async (notification: DesktopNotificationPayload) => {
    debugLog("🔔 ============ DESKTOP NOTIFICATION CLICKED ============");
    debugLog("🔔 Notification payload:", JSON.stringify(notification, null, 2));

    if (notification.taskId) {
      debugLog("📋 Opening task:", notification.taskId);
      try {
        const task = await invoke<Task | null>("get_task_by_id", { taskId: notification.taskId });
        if (task) {
          debugLog("✅ Task found, opening detail...");
          openTaskDetail(task);
        } else {
          console.error("❌ Task not found:", notification.taskId);
        }
      } catch (error) {
        console.error("❌ Failed to open task:", error);
      }
    } else if (notification.screenshotId) {
      debugLog("📸 Opening screenshot:", notification.screenshotId);
      try {
        const screenshot = await findScreenshotById(notification.screenshotId);
        if (screenshot) {
          debugLog("✅ Screenshot found, opening detail...");
          await openScreenshotDetail(screenshot);
        } else {
          console.error("❌ Screenshot not found:", notification.screenshotId);
        }
      } catch (error) {
        console.error("❌ Failed to open screenshot:", error);
      }
    } else {
      debugLog("⚠️ No screenshotId or taskId in notification payload");
    }

    debugLog("🔔 =====================================================");
  });

  const initializeApp = useCallback(async () => {
    await Promise.all([loadScreenshots(), loadCategories()]);

    try {
      const settings = await invoke<{ onboarding_completed: boolean }>("get_settings");
      if (!settings.onboarding_completed) {
        setShowOnboarding(true);
      }
    } catch (error) {
      console.error("Failed to check onboarding status:", error);
    }
  }, [loadCategories, loadScreenshots]);

  const handleScreenshotDetected = useEffectEvent((payload: unknown) => {
    if (import.meta.env.DEV) {
      debugLog("New screenshot detected:", payload);
    }

    setCategoryFilter(null);
    setScreenshotsPage(1);
    window.setTimeout(() => {
      void loadScreenshots();
    }, SCREENSHOT_DETECTION_DELAY_MS);
  });

  const handleScreenshotProcessed = useEffectEvent(async (screenshotId: string) => {
    if (import.meta.env.DEV) {
      debugLog("🎉 Screenshot processed event received:", screenshotId);
      debugLog("Reloading screenshots and tasks...");
    }

    await loadScreenshots();

    try {
      const screenshot = await findScreenshotById(screenshotId);

      if (!screenshot) {
        return;
      }

      const screenshotTasks = await loadTasksForScreenshot(screenshotId);
      const notificationTitle =
        screenshotTasks.length > 0
          ? `${screenshotTasks.length} task${screenshotTasks.length === 1 ? "" : "s"} extracted`
          : "Image processed";
      const notificationMessage = screenshot.category ? `Category: ${screenshot.category}` : "Processing complete";

      addNotification({
        title: notificationTitle,
        message: notificationMessage,
        type: "info",
        details: {
          category: screenshot.category || undefined,
          tasksCount: screenshotTasks.length,
        },
        onClick: () => {
          if (screenshotTasks.length > 0) {
            openTaskDetail(screenshotTasks[0]);
            return;
          }

          void openScreenshotDetail(screenshot);
        },
      });

      try {
        const notificationBody = buildScreenshotNotificationBody(screenshot, screenshotTasks);

        await invoke("send_desktop_notification", {
          title: notificationTitle,
          body: notificationBody,
          payload: {
            kind: screenshotTasks.length > 0 ? "task" : "screenshot",
            screenshotId,
            taskId: screenshotTasks[0]?.id,
          },
        });
      } catch (error) {
        console.error("❌ Failed to send screenshot notification:", error);
      }

      if (selectedScreenshot?.id === screenshotId) {
        setSelectedScreenshot(screenshot);
        setSelectedScreenshotTasks(screenshotTasks);
      }
    } catch (error) {
      console.error("Failed to update screenshot details:", error);
    }
  });

  const handleScreenshotNotesUpdated = useEffectEvent(async (screenshotId: string) => {
    if (import.meta.env.DEV) {
      debugLog("Screenshot notes updated, refreshing data");
    }

    await loadScreenshots();

    if (selectedScreenshot?.id !== screenshotId) {
      return;
    }

    try {
      const updatedScreenshot = await findScreenshotById(screenshotId);
      if (updatedScreenshot) {
        setSelectedScreenshot(updatedScreenshot);
      }
    } catch (error) {
      console.error("Failed to refresh screenshot details:", error);
    }
  });

  const handleReminderDue = useEffectEvent(async (task: Task) => {
    if (import.meta.env.DEV) {
      debugLog("Reminder due, opening task:", task);
    }

    addNotification({
      title: "Task Reminder",
      message: task.title,
      type: "info",
      details: {
        category: task.category || undefined,
      },
      onClick: () => {
        openTaskDetail(task);
      },
    });

    try {
      await invoke("send_desktop_notification", {
        title: "Task Reminder",
        body: `📋 ${task.title}`,
        payload: {
          kind: "task",
          taskId: task.id,
        },
      });
    } catch (error) {
      console.error("❌ Failed to send task reminder notification:", error);
    }
  });

  const handlePendingScreenshotReview = useEffectEvent(async (payload: PendingScreenshot | string) => {
    const data =
      typeof payload === "string"
        ? (() => {
            try {
              return JSON.parse(payload) as PendingScreenshot;
            } catch (error) {
              console.error("Failed to parse pending screenshot payload:", error);
              return null;
            }
          })()
        : payload;

    if (!data) {
      return;
    }

    setPendingScreenshot(data);

    if (showOnboarding) {
      try {
        await invoke("set_onboarding_completed", { completed: true });
      } catch (error) {
        console.error("Failed to save onboarding status:", error);
      }
    }

    setShowOnboarding(false);
  });

  const handleTaskUpdated = useEffectEvent(async () => {
    if (!selectedScreenshot?.id) {
      return;
    }

    try {
      const screenshotTasks = await loadTasksForScreenshot(selectedScreenshot.id);
      setSelectedScreenshotTasks(screenshotTasks);
    } catch (error) {
      console.error("Failed to refresh screenshot tasks:", error);
    }
  });

  const handleDataCleared = useEffectEvent(() => {
    if (import.meta.env.DEV) {
      debugLog("Data cleared, refreshing everything");
    }

    void loadScreenshots();
    setSelectedScreenshot(null);
    setSelectedTask(null);
    setSelectedScreenshotTasks([]);
    setSelectedScreenshots(new Set());
    setBulkSelectMode(false);
    setScreenshotsPage(1);
    setCategoryFilter(null);
  });

  useEffect(() => {
    void initializeApp();
  }, [initializeApp]);

  useEffect(() => {
    let focusTimeout = 0;

    const handleFocus = () => {
      window.clearTimeout(focusTimeout);
      focusTimeout = window.setTimeout(() => {
        if (import.meta.env.DEV) {
          debugLog("Window focused, reloading screenshots...");
        }
        void loadScreenshots();
      }, FOCUS_RELOAD_DELAY_MS);
    };

    window.addEventListener("focus", handleFocus);
    return () => {
      window.removeEventListener("focus", handleFocus);
      window.clearTimeout(focusTimeout);
    };
  }, [loadScreenshots]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (confirmDialog.isOpen) {
        return;
      }

      const typing = isTypingInInput(event);

      if (
        !typing &&
        event.key === "Escape" &&
        showVaultWorkspace &&
        !showSettings &&
        !showSearch &&
        !showKeyboardShortcuts &&
        !pendingScreenshot &&
        !selectedScreenshot &&
        !selectedTask
      ) {
        stopEvent(event);
        if (bulkSelectMode) {
          setBulkSelectMode(false);
          setSelectedScreenshots(new Set());
        } else {
          setShowVaultWorkspace(false);
        }
        return;
      }

      if (
        !typing &&
        event.key === "Escape" &&
        bulkSelectMode &&
        !showVaultWorkspace &&
        !showSettings &&
        !showSearch &&
        !showKeyboardShortcuts &&
        !pendingScreenshot &&
        !selectedScreenshot &&
        !selectedTask
      ) {
        stopEvent(event);
        setBulkSelectMode(false);
        setSelectedScreenshots(new Set());
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key === "k") {
        stopEvent(event);
        setShowSearch(true);
        return;
      }

      if (!typing && event.key === "?" && !event.ctrlKey && !event.metaKey && !event.altKey) {
        stopEvent(event);
        setShowKeyboardShortcuts(true);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    bulkSelectMode,
    confirmDialog.isOpen,
    pendingScreenshot,
    selectedScreenshot,
    selectedTask,
    showKeyboardShortcuts,
    showSearch,
    showSettings,
    showVaultWorkspace,
  ]);

  useEffect(() => {
    let disposed = false;
    let cleanup = CLOSE_DIALOG;

    void setupEventListeners({
      [EVENTS.DESKTOP_NOTIFICATION_CLICKED]: async (event) => {
        await handleDesktopNotificationClick((event as { payload: DesktopNotificationPayload }).payload);
      },
      [EVENTS.SCREENSHOT_DETECTED]: (event) => {
        handleScreenshotDetected((event as { payload: unknown }).payload);
      },
      [EVENTS.SCREENSHOT_PROCESSED]: async (event) => {
        await handleScreenshotProcessed((event as { payload: string }).payload);
      },
      [EVENTS.SCREENSHOT_DELETED]: () => {
        void loadScreenshots();
      },
      [EVENTS.SCREENSHOTS_DELETED]: () => {
        void loadScreenshots();
        setSelectedScreenshots(new Set());
        setBulkSelectMode(false);
      },
      [EVENTS.CATEGORIES_UPDATED]: () => {
        void loadCategories();
        void loadScreenshots();
      },
      [EVENTS.SCREENSHOT_NOTES_UPDATED]: async (event) => {
        await handleScreenshotNotesUpdated((event as { payload: string }).payload);
      },
      [EVENTS.REMINDER_DUE]: async (event) => {
        await handleReminderDue((event as { payload: Task }).payload);
      },
      [EVENTS.SCREENSHOT_PENDING_REVIEW]: async (event) => {
        await handlePendingScreenshotReview((event as { payload: PendingScreenshot | string }).payload);
      },
      [EVENTS.TASK_UPDATED]: async () => {
        await handleTaskUpdated();
      },
      [EVENTS.DATA_CLEARED]: () => {
        handleDataCleared();
      },
    }).then((nextCleanup) => {
      if (disposed) {
        nextCleanup();
        return;
      }

      cleanup = nextCleanup;
    });

    return () => {
      disposed = true;
      cleanup();
    };
  }, [loadCategories, loadScreenshots]);

  useEffect(() => {
    // Reset to page 1 when category filter changes
    setScreenshotsPage(1);
  }, [categoryFilter]);

  const closeScreenshotDetail = () => {
    setSelectedScreenshot(null);
    setSelectedScreenshotTasks([]);
  };

  const closeTaskDetail = () => {
    setSelectedTask(null);
  };

  const handleOnboardingComplete = async () => {
    try {
      await invoke("set_onboarding_completed", { completed: true });
      setShowOnboarding(false);
    } catch (error) {
      console.error("Failed to save onboarding status:", error);
    }
  };

  const handleOnboardingSkip = async () => {
    // Mark as completed even when skipped so it doesn't show again
    try {
      await invoke("set_onboarding_completed", { completed: true });
      setShowOnboarding(false);
    } catch (error) {
      console.error("Failed to save onboarding status:", error);
    }
  };

  const navigateScreenshot = (direction: 'next' | 'prev') => {
    if (!selectedScreenshot) return;

    const currentIndex = filteredScreenshots.findIndex(s => s.id === selectedScreenshot.id);
    if (currentIndex === -1) return;

    const newIndex = direction === 'next' ? currentIndex + 1 : currentIndex - 1;
    if (newIndex >= 0 && newIndex < filteredScreenshots.length) {
      openScreenshotDetail(filteredScreenshots[newIndex]);
    }
  };

  const processScreenshot = async (screenshotId: string) => {
    setProcessing(screenshotId);
    setProcessingResult(null);

    try {
      const result = await invoke<AnalysisResult>("process_screenshot", {
        screenshotId,
      });
      setProcessingResult(result);
      // Reload screenshots to show updated status
      await loadScreenshots();
    } catch (error) {
      console.error("Failed to process screenshot:", error);
      setConfirmDialog({
        isOpen: true,
        title: "Error",
        message: `Failed to process screenshot: ${error}`,
        onConfirm: closeConfirmDialog,
      });
    } finally {
      setProcessing(null);
    }
  };

  const deleteSelectedScreenshots = async () => {
    if (selectedScreenshots.size === 0) return;

    setConfirmDialog({
      isOpen: true,
      title: "Delete Images",
      message: `Are you sure you want to delete ${selectedScreenshots.size} image${selectedScreenshots.size === 1 ? "" : "s"}?\nThis action cannot be undone.`,
      onConfirm: async () => {
        try {
          const screenshotIds = Array.from(selectedScreenshots);
          await invoke("delete_screenshots", { screenshotIds });
          await loadScreenshots(); // Refresh list
          closeConfirmDialog();
        } catch (error) {
          console.error("Failed to delete screenshots:", error);
          closeConfirmDialog();
          // Show error in a new dialog
          setConfirmDialog({
            isOpen: true,
            title: "Error",
            message: `Failed to delete screenshots: ${error}`,
            onConfirm: closeConfirmDialog,
          });
        }
      },
    });
  };

  const toggleScreenshotSelection = (screenshotId: string) => {
    setSelectedScreenshots((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(screenshotId)) {
        newSet.delete(screenshotId);
      } else {
        newSet.add(screenshotId);
      }
      return newSet;
    });
  };

  // Filter screenshots by category
  const filteredScreenshots = categoryFilter
    ? allScreenshots.filter((s) => s.category === categoryFilter)
    : allScreenshots;

  // Client-side pagination
  const startIndex = (screenshotsPage - 1) * SCREENSHOTS_PER_PAGE;
  const endIndex = startIndex + SCREENSHOTS_PER_PAGE;
  const paginatedScreenshots = filteredScreenshots.slice(startIndex, endIndex);

  // Calculate total pages based on filtered results
  const totalPages = Math.ceil(filteredScreenshots.length / SCREENSHOTS_PER_PAGE);

  // Category counts - dynamically calculated from all loaded screenshots
  const categoryCounts: Record<string, number> = {
    all: allScreenshots.length,
  };

  allScreenshots.forEach((screenshot) => {
    if (!screenshot.category) {
      return;
    }

    categoryCounts[screenshot.category] = (categoryCounts[screenshot.category] || 0) + 1;
  });

  categories.forEach((category) => {
    categoryCounts[category.name] = categoryCounts[category.name] || 0;
  });

  const openVaultWorkspace = (nextFilter: string | null = categoryFilter) => {
    setCategoryFilter(nextFilter);
    setScreenshotsPage(1);
    setShowVaultWorkspace(true);
  };

  const closeVaultWorkspace = () => {
    setShowVaultWorkspace(false);
    setShowVaultTooltip(false);
    setBulkSelectMode(false);
    setSelectedScreenshots(new Set());
  };

  const renderVaultWorkspace = (containerClassName: string, showHeader = true) => (
    <div className={containerClassName}>
      {showHeader && (
        <div className="flex-shrink-0 pb-4 mb-4 border-b border-border-subtle">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-semibold text-text-primary">Vault</h2>
              <div
                className="relative"
                onMouseEnter={() => setShowVaultTooltip(true)}
                onMouseLeave={() => setShowVaultTooltip(false)}
              >
                <svg
                  className="w-4 h-4 text-text-tertiary cursor-help hover:text-text-secondary transition-colors"
                  fill="currentColor"
                  viewBox="0 0 20 20"
                >
                  <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clipRule="evenodd" />
                </svg>
                {showVaultTooltip && (
                  <div className="absolute left-0 top-6 z-50 w-64 p-3 bg-bg-elevated border border-border-subtle rounded-lg shadow-lg text-xs text-text-secondary leading-relaxed">
                    All your captured images, automatically organized and read by AI. Click any image to view extracted text, add notes, or filter by category. Everything stays on your device.
                  </div>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2">
              {bulkSelectMode && selectedScreenshots.size > 0 && (
                <button
                  onClick={deleteSelectedScreenshots}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-sm text-error hover:bg-error/10 rounded-lg transition-all"
                >
                  <svg className="w-4 h-4" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                    <path d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                  </svg>
                  Delete ({selectedScreenshots.size})
                </button>
              )}
              <button
                onClick={() => {
                  setBulkSelectMode(!bulkSelectMode);
                  setSelectedScreenshots(new Set());
                }}
                className={`p-2 text-text-secondary hover:text-text-primary hover:bg-bg-tertiary rounded-lg transition-all ${bulkSelectMode ? "bg-accent/10 text-accent" : ""}`}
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
                  <path d="M8 6h12M8 12h12M8 18h12" />
                  <path d="M4 6h.01M4 12h.01M4 18h.01" strokeWidth="3" />
                </svg>
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="flex gap-2 mt-4 p-1 bg-bg-tertiary rounded-lg flex-wrap">
          <button
            onClick={() => {
              setCategoryFilter(null);
              setScreenshotsPage(1);
            }}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-all ${
              categoryFilter === null ? "bg-surface text-text-primary" : "text-text-tertiary hover:text-text-secondary"
            }`}
          >
            All ({categoryCounts.all})
          </button>
          {categories.map((category) => (
            <button
              key={category.id}
              onClick={() => {
                setCategoryFilter(category.name);
                setScreenshotsPage(1);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-all capitalize ${
                categoryFilter === category.name
                  ? "bg-surface text-text-primary"
                  : "text-text-tertiary hover:text-text-secondary"
              }`}
            >
              {category.name} ({categoryCounts[category.name] || 0})
            </button>
          ))}
        </div>

      <div className="flex-1 overflow-y-auto min-h-0">
        {filteredScreenshots.length === 0 ? (
          <div className="empty-state">
            <p className="empty-state-title">
              {categoryFilter ? `No ${categoryFilter} images` : "No images yet"}
            </p>
            <p className="empty-state-description">
              {categoryFilter ? "Try a different category filter" : "Capture an image to get started!"}
            </p>
            {!categoryFilter && (
              <div className="mt-4 text-xs text-text-tertiary">
                <p>Press Win + PrtScn and save to:</p>
                <code className="bg-bg-tertiary px-2 py-1 rounded mt-1 inline-block">
                  Pictures\Screenshots
                </code>
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4 p-1">
            {paginatedScreenshots.map((screenshot) => (
              <div
                key={screenshot.id}
                className={`group relative rounded-lg cursor-pointer transition-all hover:ring-2 hover:ring-accent/50 ${
                  selectedScreenshots.has(screenshot.id) ? "ring-2 ring-accent/50" : ""
                }`}
                onClick={() => !bulkSelectMode && openScreenshotDetail(screenshot)}
              >
                {bulkSelectMode && (
                  <div className="absolute top-2 left-2 z-10">
                    <input
                      type="checkbox"
                      checked={selectedScreenshots.has(screenshot.id)}
                      onChange={() => toggleScreenshotSelection(screenshot.id)}
                      onClick={(e) => e.stopPropagation()}
                      className="w-5 h-5 rounded border-2 border-white shadow-lg cursor-pointer"
                    />
                  </div>
                )}

                <div className="aspect-[4/3] bg-bg-tertiary relative overflow-hidden rounded-t-lg">
                  <img
                    src={convertFileSrc(screenshot.file_path)}
                    alt="Captured image"
                    className="w-full h-full object-cover object-left-top"
                    onError={(e) => {
                      e.currentTarget.style.display = "none";
                      const fallback = document.createElement("div");
                      fallback.className = "w-full h-full flex items-center justify-center bg-bg-tertiary";
                      fallback.innerHTML = `<svg class="w-12 h-12 text-text-tertiary" viewBox="0 0 24 24" fill="none"><rect x="4" y="3" width="16" height="16" rx="2" stroke="currentColor" stroke-width="2.2" opacity="0.35"/><rect x="3" y="6" width="16" height="16" rx="2" stroke="currentColor" stroke-width="2.2" opacity="0.65"/><rect x="5" y="9" width="16" height="16" rx="2" stroke="currentColor" stroke-width="2.4" opacity="1"/></svg>`;
                      e.currentTarget.parentElement?.appendChild(fallback);
                    }}
                  />

                  {screenshot.status === "pending_ai" && (
                    <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          processScreenshot(screenshot.id);
                        }}
                        disabled={processing === screenshot.id}
                        className="btn-primary text-sm disabled:opacity-50"
                      >
                        {processing === screenshot.id ? "Processing..." : "Process"}
                      </button>
                    </div>
                  )}
                </div>

                <div className="bg-bg-elevated p-2 border-t border-border-subtle rounded-b-lg overflow-hidden">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-text-tertiary truncate">
                      {formatLocalDate(screenshot.taken_at)}
                    </span>
                    {screenshot.category && (
                      <span
                        className="text-xs px-2 py-0.5 rounded capitalize font-medium flex-shrink-0 truncate max-w-[100px]"
                        style={getCategoryStyles(getCategoryByName(categories, screenshot.category))}
                        title={screenshot.category}
                      >
                        {screenshot.category}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {filteredScreenshots.length > 0 && totalPages > 1 && (
        <div className="flex-shrink-0 flex items-center justify-between pt-4 border-t border-border-subtle">
          <button
            onClick={() => setScreenshotsPage(Math.max(1, screenshotsPage - 1))}
            disabled={screenshotsPage === 1}
            className="btn-secondary text-sm disabled:opacity-50 disabled:cursor-not-allowed"
          >
            ← Previous
          </button>
          <span className="text-sm text-text-tertiary">
            Page {screenshotsPage} of {totalPages}
          </span>
          <button
            onClick={() => setScreenshotsPage(Math.min(totalPages, screenshotsPage + 1))}
            disabled={screenshotsPage === totalPages}
            className="btn-secondary text-sm disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Next →
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div className="flex flex-col h-screen bg-bg-primary">
      {/* Header */}
      <header className="flex-shrink-0 bg-bg-secondary/95 backdrop-blur-md border-b border-border-subtle sticky top-0 z-10">
        <div className="px-6 py-3.5 flex items-center justify-between">
          {/* Left - Logo & Title */}
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-md bg-gradient-to-br from-[#667eea] to-[#764ba2] flex items-center justify-center">
              <svg className="w-4 h-4 text-white" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                <rect x="5" y="4" width="14" height="14" rx="1.5" stroke="currentColor" strokeWidth="2.5" opacity="0.4"/>
                <rect x="4" y="6" width="14" height="14" rx="1.5" stroke="currentColor" strokeWidth="2.5" opacity="0.7"/>
                <rect x="6" y="8" width="14" height="14" rx="1.5" stroke="currentColor" strokeWidth="2.5"/>
              </svg>
            </div>
            <h1 className="text-base font-semibold text-text-primary tracking-tight">
              Afterthought
            </h1>
          </div>

          {/* Right - Actions */}
          <div className="flex items-center gap-2">
            <button
              onClick={() => openVaultWorkspace()}
              className="flex items-center gap-2 px-3 py-1.5 text-sm text-text-secondary hover:text-text-primary bg-bg-tertiary/50 hover:bg-bg-tertiary rounded-lg transition-all border border-border-subtle"
              title="Open Vault"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" stroke="currentColor">
                <path d="M4 7.5A2.5 2.5 0 0 1 6.5 5h3.879a2.5 2.5 0 0 1 1.768.732l.621.621A2.5 2.5 0 0 0 14.536 7H17.5A2.5 2.5 0 0 1 20 9.5v7A2.5 2.5 0 0 1 17.5 19h-11A2.5 2.5 0 0 1 4 16.5v-9Z" />
                <path d="M4 10h16" />
              </svg>
              <span className="text-xs">Vault</span>
            </button>

            {/* Search Button */}
            <button
              onClick={() => setShowSearch(true)}
              className="flex items-center gap-2 px-3 py-1.5 text-sm text-text-secondary hover:text-text-primary bg-bg-tertiary/50 hover:bg-bg-tertiary rounded-lg transition-all border border-border-subtle"
              title="Search (Ctrl+K)"
            >
              <svg className="w-4 h-4" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                <path d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              <span className="text-xs">Search</span>
            </button>

            {/* Divider */}
            <div className="w-px h-5 bg-border-subtle"></div>

            {/* Shortcuts Button */}
            <button
              onClick={() => setShowKeyboardShortcuts(true)}
              className="p-2 text-text-secondary hover:text-text-primary hover:bg-bg-tertiary rounded-lg transition-all"
              title="Keyboard shortcuts (?)"
            >
              <svg className="w-5 h-5" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                <rect x="2" y="5" width="20" height="14" rx="2" />
                <path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M8 14h8" strokeWidth="2.5" />
              </svg>
            </button>

            {/* Settings Button */}
            <button
              onClick={() => setShowSettings(true)}
              className="p-2 text-text-secondary hover:text-text-primary hover:bg-bg-tertiary rounded-lg transition-all"
              title="Settings"
            >
              <svg className="w-5 h-5" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                <path d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                <path d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 overflow-hidden p-6">
        <div className="max-w-7xl mx-auto flex h-full min-h-0 flex-col gap-6">
          {/* Processing Result */}
          {processingResult && (
            <div className="card flex-shrink-0">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-semibold text-text-primary">Processing Result</h2>
                <button
                  onClick={() => setProcessingResult(null)}
                  className="text-text-tertiary hover:text-text-primary text-2xl leading-none transition-colors"
                  title="Close"
                >
                  ×
                </button>
              </div>
              <div className="space-y-3">
                <div>
                  <span className="text-sm font-medium text-text-secondary">Category: </span>
                  <span
                    className="text-xs px-2 py-0.5 rounded capitalize font-medium inline-flex"
                    style={getCategoryStyles(getCategoryByName(categories, processingResult.category))}
                  >
                    {processingResult.category}
                  </span>
                </div>
                {processingResult.summary && (
                  <div>
                    <span className="text-sm font-medium text-text-secondary">Summary: </span>
                    <span className="text-sm text-text-primary">{processingResult.summary}</span>
                  </div>
                )}
                <div>
                  <span className="text-sm font-medium text-text-secondary">Tasks Found: </span>
                  <span className="text-sm text-text-primary">
                    {processingResult.tasks.length}
                  </span>
                </div>
                {processingResult.extracted_text && (
                  <div>
                    <span className="text-sm font-medium text-text-secondary block mb-1">
                      Extracted Text:
                    </span>
                    <div className="text-sm text-text-primary bg-bg-tertiary p-3 rounded-lg max-h-32 overflow-y-auto">
                      {processingResult.extracted_text}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          <div className="min-h-0 flex-1">
            <TaskList />
          </div>
        </div>
      </main>

      {showVaultWorkspace && (
        <div
          className="fixed inset-0 z-30 bg-black/70 backdrop-blur-sm p-4 sm:p-6"
          onClick={closeVaultWorkspace}
        >
          <div
            className="mx-auto flex h-full max-w-7xl flex-col"
            onClick={(event) => {
              event.stopPropagation();
            }}
          >
            <div className="mb-3 flex items-center justify-between px-1">
              <div>
                <h2 className="text-lg font-semibold text-text-primary">Vault</h2>
                <p className="mt-1 max-w-2xl text-sm text-text-secondary">
                  Vault keeps every capture in one place, so you can quickly find past screenshots, review extracted text, and reopen the context behind any task.
                </p>
              </div>
              <button
                onClick={closeVaultWorkspace}
                className="btn-secondary text-sm"
              >
                Close
              </button>
            </div>
            {renderVaultWorkspace("card flex flex-col h-full overflow-hidden animate-scale-in", false)}
          </div>
        </div>
      )}

      {/* Settings Modal */}
      {showSettings && (
        <Suspense fallback={<ModalLoadingFallback />}>
          <Settings
            onClose={() => setShowSettings(false)}
            onReplayOnboarding={() => setShowOnboarding(true)}
          />
        </Suspense>
      )}

      {/* Keyboard Shortcuts Modal */}
      {showKeyboardShortcuts && (
        <Suspense fallback={<ModalLoadingFallback />}>
          <KeyboardShortcuts onClose={() => setShowKeyboardShortcuts(false)} />
        </Suspense>
      )}

      {/* Unified Detail Modal - Screenshot */}
      {selectedScreenshot && !selectedTask && (
        <Suspense fallback={<ModalLoadingFallback />}>
          <UnifiedDetail
            screenshot={selectedScreenshot}
            tasks={selectedScreenshotTasks}
            onClose={closeScreenshotDetail}
            onNext={() => navigateScreenshot('next')}
            onPrev={() => navigateScreenshot('prev')}
            hasNext={filteredScreenshots.findIndex(s => s.id === selectedScreenshot.id) < filteredScreenshots.length - 1}
            hasPrev={filteredScreenshots.findIndex(s => s.id === selectedScreenshot.id) > 0}
            onTaskClick={openTaskDetail}
          />
        </Suspense>
      )}

      {/* Unified Detail Modal - Task */}
      {selectedTask && (
        <Suspense fallback={<ModalLoadingFallback />}>
          <UnifiedDetail
            task={selectedTask}
            onClose={closeTaskDetail}
          />
        </Suspense>
      )}

      {/* Notification Container */}
      <NotificationContainer
        notifications={notifications}
        onDismiss={dismissNotification}
      />

      {/* Search Modal */}
      {showSearch && (
        <Suspense fallback={<ModalLoadingFallback />}>
          <Search
            onClose={() => setShowSearch(false)}
            onSelectScreenshot={(screenshot) => {
              openScreenshotDetail(screenshot);
            }}
          />
        </Suspense>
      )}

      {/* Pending Screenshot Prompt */}
      {pendingScreenshot && (
        <Suspense fallback={<ModalLoadingFallback />}>
          <PendingScreenshotPrompt
            data={pendingScreenshot}
            onClose={() => setPendingScreenshot(null)}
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
        onCancel={closeConfirmDialog}
        variant={confirmDialog.title === "Error" ? "warning" : "danger"}
        type={confirmDialog.title === "Error" ? "alert" : "confirm"}
      />

      {/* Onboarding Flow */}
      {showOnboarding && (
        <Suspense fallback={<ModalLoadingFallback />}>
          <Onboarding
            onComplete={handleOnboardingComplete}
            onSkip={handleOnboardingSkip}
          />
        </Suspense>
      )}
    </div>
  );
}

export default App;
