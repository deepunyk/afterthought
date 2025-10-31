import { useEffect, useState } from "react";
import { invoke, convertFileSrc } from "@tauri-apps/api/core";
import { listen, emit } from "@tauri-apps/api/event";
import { sendNotification, onAction, registerActionTypes, isPermissionGranted, requestPermission } from "@tauri-apps/plugin-notification";
import Settings from "./components/Settings";
import TaskList from "./components/TaskList";
import UnifiedDetail from "./components/UnifiedDetail";
import NotificationContainer from "./components/NotificationContainer";
import { NotificationData } from "./components/Notification";
import Search from "./components/Search";
import KeyboardShortcuts from "./components/KeyboardShortcuts";
import PendingScreenshotPrompt from "./components/PendingScreenshotPrompt";
import ConfirmDialog from "./components/ConfirmDialog";
import Onboarding from "./components/Onboarding";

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

interface AnalysisResult {
  extracted_text: string;
  category: string;
  tasks: Array<{
    title: string;
    description: string | null;
    priority: number;
    confidence: number;
  }>;
  summary: string | null;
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

interface CustomCategory {
  id: number;
  name: string;
  prompt: string;
  creates_tasks: boolean;
  color: string;
  created_at: string;
  updated_at: string;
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
  const screenshotsPerPage = 12;
  const [categories, setCategories] = useState<CustomCategory[]>([]);
  const [notifications, setNotifications] = useState<NotificationData[]>([]);
  const [showVaultTooltip, setShowVaultTooltip] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [showKeyboardShortcuts, setShowKeyboardShortcuts] = useState(false);
  const [pendingScreenshot, setPendingScreenshot] = useState<{id: string, filename: string, file_path: string} | null>(null);
  const [isLoading, setIsLoading] = useState(true);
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
    onConfirm: () => {},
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

  useEffect(() => {
    // Setup notifications
    const setupNotifications = async () => {
      console.log("🔧 Setting up notifications...");

      // Check and request permissions
      try {
        let permissionGranted = await isPermissionGranted();
        console.log("📋 Notification permission granted:", permissionGranted);

        if (!permissionGranted) {
          console.log("🔒 Requesting notification permission...");
          const permission = await requestPermission();
          permissionGranted = permission === 'granted';
          console.log("📋 Permission request result:", permission);
        }

        if (!permissionGranted) {
          console.error("❌ Notification permission not granted");
          return;
        }
      } catch (error) {
        console.error("Failed to check/request notification permission:", error);
      }

      // Set up notification action listener FIRST
      console.log("🎧 Setting up notification action listener...");
      try {
        await onAction(async (notification) => {
          console.log("🔔 ============ NOTIFICATION ACTION RECEIVED ============");
          console.log("🔔 Full notification object:", JSON.stringify(notification, null, 2));

          // Bring window to foreground
          try {
            console.log("⬆️ Attempting to bring window forward...");
            await invoke("bring_window_forward");
            console.log("✅ Window brought forward successfully");
          } catch (e) {
            console.error("❌ Failed to bring window forward:", e);
          }

          // Handle different notification types based on extra data
          if (notification.extra) {
            console.log("📦 Notification extra data:", notification.extra);
            if (notification.extra.screenshotId) {
              const screenshotId = notification.extra.screenshotId as string;
              console.log("📸 Opening screenshot:", screenshotId);
              try {
                const allScreenshotsData = await invoke<Screenshot[]>("get_screenshots", {
                  limit: 10000,
                  offset: 0,
                });
                const screenshot = allScreenshotsData.find((s) => s.id === screenshotId);
                if (screenshot) {
                  console.log("✅ Screenshot found, opening detail...");
                  openScreenshotDetail(screenshot);
                } else {
                  console.error("❌ Screenshot not found:", screenshotId);
                }
              } catch (error) {
                console.error("❌ Failed to open screenshot:", error);
              }
            } else if (notification.extra.taskId) {
              const taskId = notification.extra.taskId as string;
              console.log("📋 Opening task:", taskId);
              try {
                const task = await invoke<Task | null>("get_task_by_id", { taskId });
                if (task) {
                  console.log("✅ Task found, opening detail...");
                  setSelectedTask(task);
                } else {
                  console.error("❌ Task not found:", taskId);
                }
              } catch (error) {
                console.error("❌ Failed to open task:", error);
              }
            } else {
              console.log("⚠️ No screenshotId or taskId in extra data");
            }
          } else {
            console.log("⚠️ No extra data in notification");
          }
          console.log("🔔 ====================================================");
        });
        console.log("✅ Notification action listener registered");
      } catch (error) {
        console.error("❌ Failed to register action listener:", error);
      }

      // Register action types (may not work on Windows)
      try {
        console.log("📝 Registering notification action types...");
        await registerActionTypes([
          {
            id: "screenshot-action",
            actions: [
              {
                id: "open",
                title: "Open",
                foreground: true,
              }
            ]
          },
          {
            id: "task-action",
            actions: [
              {
                id: "open",
                title: "Open",
                foreground: true,
              }
            ]
          }
        ]);
        console.log("✅ Notification action types registered");
      } catch (error) {
        console.error("⚠️ Failed to register action types (may not be supported on Windows):", error);
      }
    };
    setupNotifications();

    // Load initial data
    const initializeApp = async () => {
      setIsLoading(true);
      await Promise.all([
        loadScreenshots(),
        loadCategories()
      ]);

      // Check onboarding status
      try {
        const settings = await invoke<{onboarding_completed: boolean}>("get_settings");
        if (!settings.onboarding_completed) {
          setShowOnboarding(true);
        }
      } catch (error) {
        console.error("Failed to check onboarding status:", error);
      }

      setIsLoading(false);
    };
    initializeApp();

    // Keyboard shortcuts
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't trigger keyboard shortcuts if confirm dialog is open - let it handle its own events
      if (confirmDialog.isOpen) return;

      // Don't trigger if user is typing in an input/textarea (but allow checkboxes)
      const target = e.target as HTMLElement;
      const isInput = target?.tagName === 'INPUT' && (target as HTMLInputElement)?.type !== 'checkbox' && (target as HTMLInputElement)?.type !== 'radio';
      const isTyping = isInput ||
                       target?.tagName === 'TEXTAREA' ||
                       target?.tagName === 'SELECT';

      // ESC to exit bulk select mode (but only if no modals are open)
      if (!isTyping && e.key === "Escape" && bulkSelectMode && !showSettings && !showSearch && !showKeyboardShortcuts && !pendingScreenshot && !selectedScreenshot && !selectedTask && !confirmDialog.isOpen) {
        e.preventDefault();
        e.stopPropagation();
        setBulkSelectMode(false);
        setSelectedScreenshots(new Set());
        return;
      }

      // Ctrl+K or Cmd+K for search
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        setShowSearch(true);
      }

      // ? for keyboard shortcuts help (Shift + / produces "?")
      if (!isTyping && e.key === "?" && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setShowKeyboardShortcuts(true);
      }
    };
    window.addEventListener("keydown", handleKeyDown);

    // Reload screenshots when window regains focus (for background app issue)
    // Use debouncing to avoid excessive reloads
    let focusTimeout: number;
    const handleFocus = () => {
      clearTimeout(focusTimeout);
      focusTimeout = setTimeout(() => {
        console.log("Window focused, reloading screenshots...");
        loadScreenshots();
      }, 500); // Wait 500ms after focus to reload
    };
    window.addEventListener("focus", handleFocus);

    // Listen for new screenshot events
    const screenshotUnlisten = listen("screenshot-detected", (event) => {
      console.log("New screenshot detected:", event.payload);

      // Reset to page 1 and clear filters to see the new screenshot
      // This will trigger the useEffect to reload
      setCategoryFilter(null);
      setScreenshotsPage(1);

      // Force immediate reload in addition to useEffect
      setTimeout(() => loadScreenshots(), 100);
    });

    // Listen for screenshot processing completion
    const processingUnlisten = listen("screenshot-processed", async (event) => {
      console.log("🎉 Screenshot processed event received:", event.payload);
      const screenshotId = event.payload as string;

      // Reload both screenshots and tasks
      console.log("Reloading screenshots and tasks...");
      await loadScreenshots();
      // Tasks will reload via their own event listener

      // Get screenshot details for notification
      try {
        const allScreenshotsData = await invoke<Screenshot[]>("get_screenshots", {
          limit: 10000,
          offset: 0,
        });
        const screenshot = allScreenshotsData.find((s) => s.id === screenshotId);

        if (screenshot) {
          // Get tasks for this screenshot
          const allTasks = await invoke<Task[]>("get_tasks", {
            status: null,
            limit: 100,
            offset: 0,
          });
          const screenshotTasks = allTasks.filter(
            (task) => task.screenshot_id === screenshotId
          );

          // Show a clickable in-app notification
          const notificationTitle = screenshotTasks.length > 0
            ? `${screenshotTasks.length} task${screenshotTasks.length === 1 ? '' : 's'} extracted`
            : "Image processed";
          const notificationMessage = screenshot.category
            ? `Category: ${screenshot.category}`
            : "Processing complete";

          addNotification({
            title: notificationTitle,
            message: notificationMessage,
            type: "info",
            details: {
              category: screenshot.category || undefined,
              tasksCount: screenshotTasks.length,
            },
            onClick: () => {
              // Open the screenshot detail modal when notification is clicked
              openScreenshotDetail(screenshot);
            },
          });

          // Show a desktop notification using Tauri notification plugin
          try {
            // Build informative but concise notification body
            let notificationBody = "";

            if (screenshotTasks.length === 1) {
              // Single task: Show task title and reminder if present
              const task = screenshotTasks[0];
              notificationBody = task.title;

              // Add reminder date if present
              if (task.reminder_at) {
                const reminderDate = new Date(task.reminder_at);
                const today = new Date();
                const tomorrow = new Date(today);
                tomorrow.setDate(tomorrow.getDate() + 1);

                // Format reminder date contextually
                let reminderText = "";
                if (reminderDate.toDateString() === today.toDateString()) {
                  reminderText = `Reminder: Today ${reminderDate.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;
                } else if (reminderDate.toDateString() === tomorrow.toDateString()) {
                  reminderText = `Reminder: Tomorrow ${reminderDate.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`;
                } else {
                  reminderText = `Reminder: ${reminderDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;
                }
                notificationBody += ` • ${reminderText}`;
              }

              // Add category if present
              if (screenshot.category) {
                notificationBody += ` • ${screenshot.category}`;
              }
            } else if (screenshotTasks.length > 1) {
              // Multiple tasks: Show count, first task title, and category
              const firstTask = screenshotTasks[0];
              const tasksWithReminders = screenshotTasks.filter(t => t.reminder_at).length;

              notificationBody = `${screenshotTasks.length} tasks created`;

              // Add first task title (truncated if needed)
              const maxTitleLength = 40;
              const taskTitle = firstTask.title.length > maxTitleLength
                ? firstTask.title.substring(0, maxTitleLength) + "..."
                : firstTask.title;
              notificationBody += ` • "${taskTitle}"`;

              // Mention reminders if any
              if (tasksWithReminders > 0) {
                notificationBody += ` • ${tasksWithReminders} with reminder${tasksWithReminders > 1 ? 's' : ''}`;
              }
            } else {
              // No tasks: Show category only
              notificationBody = screenshot.category
                ? `Categorized as ${screenshot.category}`
                : "Image processed";
            }

            console.log("📤 Sending screenshot notification...");
            console.log("   Screenshot ID:", screenshotId);
            console.log("   Title:", notificationTitle);
            console.log("   Body:", notificationBody);

            sendNotification({
              title: notificationTitle,
              body: notificationBody,
              extra: {
                screenshotId: screenshotId,
              },
            });
            console.log("✅ Screenshot notification sent successfully");
          } catch (error) {
            console.error("❌ Failed to send screenshot notification:", error);
          }

          // If this screenshot is currently open in detail view, update it
          if (selectedScreenshot && selectedScreenshot.id === screenshotId) {
            console.log("Updating currently open screenshot in detail view");
            setSelectedScreenshot(screenshot);
            setSelectedScreenshotTasks(screenshotTasks);
          }
        }
      } catch (error) {
        console.error("Failed to update screenshot details:", error);
      }
    });

    // Listen for screenshot deletion
    const deleteUnlisten = listen("screenshot-deleted", () => {
      console.log("Screenshot deleted, refreshing data");
      loadScreenshots();
    });

    const bulkDeleteUnlisten = listen("screenshots-deleted", () => {
      console.log("Screenshots deleted, refreshing data");
      loadScreenshots();
      setSelectedScreenshots(new Set());
      setBulkSelectMode(false);
    });

    const categoriesUnlisten = listen("categories-updated", () => {
      console.log("Categories updated, refreshing data");
      loadCategories();
      loadScreenshots(); // Reload screenshots to refresh category counts
    });

    const notesUnlisten = listen("screenshot-notes-updated", async (event) => {
      console.log("Screenshot notes updated, refreshing data");
      const screenshotId = event.payload as string;

      // Reload screenshots
      await loadScreenshots();

      // If the updated screenshot is currently open, update it
      if (selectedScreenshot && selectedScreenshot.id === screenshotId) {
        const allScreenshotsData = await invoke<Screenshot[]>("get_screenshots", {
          limit: 10000,
          offset: 0,
        });
        const updatedScreenshot = allScreenshotsData.find((s) => s.id === screenshotId);
        if (updatedScreenshot) {
          setSelectedScreenshot(updatedScreenshot);
        }
      }
    });

    // Listen for reminder notifications and open task detail
    const reminderUnlisten = listen("reminder-due", async (event) => {
      console.log("Reminder due, opening task:", event.payload);
      const task = event.payload as Task;

      // Show a clickable notification in the UI
      addNotification({
        title: "Task Reminder",
        message: task.title,
        type: "info",
        details: {
          category: task.category || undefined,
        },
        onClick: () => {
          // Open the task detail modal when notification is clicked
          setSelectedTask(task);
        },
      });

      // Show a desktop notification using Tauri notification plugin
      try {
        console.log("📤 Sending task reminder notification...");
        console.log("   Task ID:", task.id);
        console.log("   Title:", "Task Reminder");
        console.log("   Body:", `📋 ${task.title}`);

        sendNotification({
          title: "Task Reminder",
          body: `📋 ${task.title}`,
          extra: {
            taskId: task.id,
          },
        });
        console.log("✅ Task reminder notification sent successfully");
      } catch (error) {
        console.error("❌ Failed to send task reminder notification:", error);
      }
    });

    // Listen for pending screenshot review prompts
    const pendingScreenshotUnlisten = listen("screenshot-pending-review", async (event) => {
      console.log("📸 Pending screenshot review event received:", event);
      console.log("📸 Event payload:", event.payload);
      console.log("📸 Payload type:", typeof event.payload);

      // Handle both string and object payloads
      let data;
      if (typeof event.payload === 'string') {
        try {
          data = JSON.parse(event.payload);
        } catch (e) {
          console.error("Failed to parse payload:", e);
          return;
        }
      } else {
        data = event.payload;
      }

      console.log("📸 Parsed data:", data);
      console.log("📸 Setting pending screenshot state...");
      setPendingScreenshot(data as {id: string, filename: string, file_path: string});

      // Close onboarding if it's open so user can see the pending screenshot prompt
      // Also mark onboarding as completed so it doesn't reopen
      if (showOnboarding) {
        try {
          await invoke("set_onboarding_completed", { completed: true });
        } catch (error) {
          console.error("Failed to save onboarding status:", error);
        }
      }
      setShowOnboarding(false);
    });

    // Listen for task updates to refresh selectedScreenshotTasks if needed
    const taskUpdatedUnlisten = listen("task-updated", async () => {
      console.log("Task updated, refreshing screenshot tasks if needed");

      // Use functional update to avoid stale closure issues
      setSelectedScreenshotTasks((currentTasks) => {
        // If we have tasks displayed, refresh them
        if (currentTasks.length > 0 && currentTasks[0].screenshot_id) {
          const screenshotId = currentTasks[0].screenshot_id;
          invoke<Task[]>("get_tasks", {
            status: null,
            limit: 100,
            offset: 0,
          }).then((allTasks) => {
            const screenshotTasks = allTasks.filter(
              (task) => task.screenshot_id === screenshotId
            );
            setSelectedScreenshotTasks(screenshotTasks);
          }).catch((error) => {
            console.error("Failed to refresh screenshot tasks:", error);
          });
        }
        return currentTasks; // Return unchanged while async fetch completes
      });
    });

    // Listen for data clearing
    const dataClearedUnlisten = listen("data-cleared", () => {
      console.log("Data cleared, refreshing everything");
      loadScreenshots();
      // Close any open details
      setSelectedScreenshot(null);
      setSelectedTask(null);
      setSelectedScreenshotTasks([]);
      setSelectedScreenshots(new Set());
      setBulkSelectMode(false);
      setScreenshotsPage(1);
      setCategoryFilter(null);
    });

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("focus", handleFocus);
      if (focusTimeout) clearTimeout(focusTimeout);
      screenshotUnlisten.then((fn) => fn());
      processingUnlisten.then((fn) => fn());
      deleteUnlisten.then((fn) => fn());
      bulkDeleteUnlisten.then((fn) => fn());
      categoriesUnlisten.then((fn) => fn());
      notesUnlisten.then((fn) => fn());
      reminderUnlisten.then((fn) => fn());
      pendingScreenshotUnlisten.then((fn) => fn());
      taskUpdatedUnlisten.then((fn) => fn());
      dataClearedUnlisten.then((fn) => fn());
    };
  }, [bulkSelectMode, showSettings, showSearch, showKeyboardShortcuts, pendingScreenshot, selectedScreenshot, selectedTask, confirmDialog.isOpen]);

  useEffect(() => {
    // Reset to page 1 when category filter changes
    setScreenshotsPage(1);
  }, [categoryFilter]);

  const loadScreenshots = async () => {
    try {
      // Load ALL screenshots at once for client-side filtering/pagination
      const result = await invoke<Screenshot[]>("get_screenshots", {
        limit: 10000,
        offset: 0,
      });
      setAllScreenshots(result);
      console.log(`Loaded ${result.length} screenshots`);
    } catch (error) {
      console.error("Failed to load screenshots:", error);
    }
  };

  const loadCategories = async () => {
    try {
      const result = await invoke<CustomCategory[]>("get_custom_categories");
      setCategories(result);
    } catch (error) {
      console.error("Failed to load categories:", error);
    }
  };


  const openScreenshotDetail = async (screenshot: Screenshot) => {
    setSelectedScreenshot(screenshot);

    // Emit event to notify TaskList to refresh
    emit("screenshot-detail-opened", screenshot.id);

    // Load tasks for this screenshot
    try {
      const allTasks = await invoke<Task[]>("get_tasks", {
        status: null,
        limit: 100,
        offset: 0,
      });

      // Filter tasks for this screenshot
      const screenshotTasks = allTasks.filter(
        (task) => task.screenshot_id === screenshot.id
      );
      setSelectedScreenshotTasks(screenshotTasks);
    } catch (error) {
      console.error("Failed to load tasks:", error);
      setSelectedScreenshotTasks([]);
    }
  };

  const closeScreenshotDetail = () => {
    setSelectedScreenshot(null);
    setSelectedScreenshotTasks([]);
  };

  const openTaskDetail = (task: Task) => {
    // Set task first, then clear screenshot to avoid empty state flash
    setSelectedTask(task);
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
        onConfirm: () => setConfirmDialog(prev => ({ ...prev, isOpen: false })),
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
          setConfirmDialog(prev => ({ ...prev, isOpen: false }));
        } catch (error) {
          console.error("Failed to delete screenshots:", error);
          setConfirmDialog(prev => ({ ...prev, isOpen: false }));
          // Show error in a new dialog
          setConfirmDialog({
            isOpen: true,
            title: "Error",
            message: `Failed to delete screenshots: ${error}`,
            onConfirm: () => setConfirmDialog(prev => ({ ...prev, isOpen: false })),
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

  const getCategoryBadgeColor = (category: string | null) => {
    const colors: Record<string, string> = {
      bug: "badge-bug",
      feature: "badge-feature",
      support: "badge-support",
      docs: "badge-docs",
      other: "badge-other",
    };
    return colors[category || "other"] || colors.other;
  };

  // Get category object by name to access its color
  const getCategoryByName = (categoryName: string | null): CustomCategory | undefined => {
    if (!categoryName) return undefined;
    return categories.find(cat => cat.name === categoryName);
  };

  // Filter screenshots by category
  const filteredScreenshots = categoryFilter
    ? allScreenshots.filter((s) => s.category === categoryFilter)
    : allScreenshots;

  // Client-side pagination
  const startIndex = (screenshotsPage - 1) * screenshotsPerPage;
  const endIndex = startIndex + screenshotsPerPage;
  const paginatedScreenshots = filteredScreenshots.slice(startIndex, endIndex);

  // Calculate total pages based on filtered results
  const totalPages = Math.ceil(filteredScreenshots.length / screenshotsPerPage);

  // Category counts - dynamically calculated from all loaded screenshots
  const categoryCounts: Record<string, number> = {
    all: allScreenshots.length,
  };

  // Add counts for each loaded category
  categories.forEach((cat) => {
    categoryCounts[cat.name] = allScreenshots.filter((s) => s.category === cat.name).length;
  });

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
      <main className="flex-1 overflow-auto p-6">
        {isLoading ? (
          <div className="flex items-center justify-center h-full">
            <div className="text-center">
              <div className="animate-spin h-12 w-12 border-4 border-accent border-t-transparent rounded-full mx-auto mb-4"></div>
              <p className="text-text-secondary">Loading your images...</p>
            </div>
          </div>
        ) : (
        <div className="max-w-7xl mx-auto space-y-6">
          {/* Processing Result */}
          {processingResult && (
            <div className="card">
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
                    className={getCategoryBadgeColor(
                      processingResult.category
                    )}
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

          {/* Two Column Layout */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Screenshots List */}
            <div className="card flex flex-col h-[calc(100vh-8rem)] overflow-hidden">
              <div className="flex-shrink-0 pb-4 mb-4 border-b border-border-subtle">
                <div className="flex items-center justify-between">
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
                        <div className="absolute left-0 top-6 z-50 w-64 p-2 bg-bg-elevated border border-border-subtle rounded-lg shadow-lg text-xs text-text-secondary">
                          Your image collection. All captured images are stored here and can be processed with AI to extract text and tasks.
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
                        <path d="M8 6h12M8 12h12M8 18h12" />
                        <path d="M4 6h.01M4 12h.01M4 18h.01" strokeWidth="3" />
                      </svg>
                    </button>
                  </div>
                </div>

                {/* Category Filter Tabs - Dynamic */}
                <div className="flex gap-2 mt-4 p-1 bg-bg-tertiary rounded-lg flex-wrap">
                  <button
                    onClick={() => setCategoryFilter(null)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-all ${
                      categoryFilter === null
                        ? "bg-surface text-text-primary"
                        : "text-text-tertiary hover:text-text-secondary"
                    }`}
                  >
                    All ({categoryCounts.all})
                  </button>
                  {categories.map((category) => (
                    <button
                      key={category.id}
                      onClick={() => setCategoryFilter(category.name)}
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
              </div>

              <div className="flex-1 overflow-y-auto min-h-0">
                {filteredScreenshots.length === 0 ? (
                  <div className="empty-state">
                    <p className="empty-state-title">
                      {categoryFilter ? `No ${categoryFilter} images` : "No images yet"}
                    </p>
                    <p className="empty-state-description">
                      {categoryFilter
                        ? "Try a different category filter"
                        : "Capture an image to get started!"}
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
                  /* Grid View */
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4 p-1">
                    {paginatedScreenshots.map((screenshot) => (
                        <div
                          key={screenshot.id}
                          className={`group relative rounded-lg cursor-pointer transition-all hover:ring-2 hover:ring-accent/50 ${
                            selectedScreenshots.has(screenshot.id) ? 'ring-2 ring-accent/50' : ''
                          }`}
                          onClick={() => !bulkSelectMode && openScreenshotDetail(screenshot)}
                        >
                          {/* Checkbox (in bulk select mode) - Top Left */}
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

                          {/* Screenshot Image */}
                          <div className="aspect-[4/3] bg-bg-tertiary relative overflow-hidden rounded-t-lg">
                            <img
                              src={convertFileSrc(screenshot.file_path)}
                              alt="Captured image"
                              className="w-full h-full object-cover object-left-top"
                              onError={(e) => {
                                e.currentTarget.style.display = 'none';
                                const fallback = document.createElement('div');
                                fallback.className = 'w-full h-full flex items-center justify-center bg-bg-tertiary';
                                fallback.innerHTML = `<svg class="w-12 h-12 text-text-tertiary" viewBox="0 0 24 24" fill="none"><rect x="4" y="3" width="16" height="16" rx="2" stroke="currentColor" stroke-width="2.2" opacity="0.35"/><rect x="3" y="6" width="16" height="16" rx="2" stroke="currentColor" stroke-width="2.2" opacity="0.65"/><rect x="5" y="9" width="16" height="16" rx="2" stroke="currentColor" stroke-width="2.4" opacity="1"/></svg>`;
                                e.currentTarget.parentElement?.appendChild(fallback);
                              }}
                            />

                            {/* Process Button (for pending) - Center on hover */}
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

                          {/* Info Bar - Bottom */}
                          <div className="bg-bg-elevated p-2 border-t border-border-subtle rounded-b-lg overflow-hidden">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs text-text-tertiary truncate">
                                {new Date(screenshot.taken_at).toLocaleDateString()}
                              </span>
                              {screenshot.category && (() => {
                                const categoryObj = getCategoryByName(screenshot.category);
                                const bgColor = categoryObj?.color || "#6b7280";
                                // Calculate a lighter background with opacity
                                return (
                                  <span
                                    className="text-xs px-2 py-0.5 rounded capitalize font-medium flex-shrink-0 truncate max-w-[100px]"
                                    style={{
                                      backgroundColor: `${bgColor}20`,
                                      color: bgColor,
                                      border: `1px solid ${bgColor}40`
                                    }}
                                    title={screenshot.category}
                                  >
                                    {screenshot.category}
                                  </span>
                                );
                              })()}
                            </div>
                          </div>
                        </div>
                      ))}
                  </div>
                )}
              </div>

              {/* Pagination Controls - Sticky at bottom */}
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

            {/* Tasks List */}
            <TaskList />
          </div>
        </div>
        )}
      </main>

      {/* Settings Modal */}
      {showSettings && (
        <Settings
          onClose={() => setShowSettings(false)}
          onReplayOnboarding={() => setShowOnboarding(true)}
        />
      )}

      {/* Keyboard Shortcuts Modal */}
      {showKeyboardShortcuts && (
        <KeyboardShortcuts onClose={() => setShowKeyboardShortcuts(false)} />
      )}

      {/* Unified Detail Modal - Screenshot */}
      {selectedScreenshot && !selectedTask && (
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
      )}

      {/* Unified Detail Modal - Task */}
      {selectedTask && (
        <UnifiedDetail
          task={selectedTask}
          onClose={closeTaskDetail}
        />
      )}

      {/* Notification Container */}
      <NotificationContainer
        notifications={notifications}
        onDismiss={dismissNotification}
      />

      {/* Search Modal */}
      {showSearch && (
        <Search
          onClose={() => setShowSearch(false)}
          onSelectScreenshot={(screenshot) => {
            openScreenshotDetail(screenshot);
          }}
        />
      )}

      {/* Pending Screenshot Prompt */}
      {pendingScreenshot && (
        <PendingScreenshotPrompt
          data={pendingScreenshot}
          onClose={() => setPendingScreenshot(null)}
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

      {/* Onboarding Flow */}
      {showOnboarding && (
        <Onboarding
          onComplete={handleOnboardingComplete}
          onSkip={handleOnboardingSkip}
        />
      )}
    </div>
  );
}

export default App;
