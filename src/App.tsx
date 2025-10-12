import { useEffect, useState } from "react";
import { invoke, convertFileSrc } from "@tauri-apps/api/core";
import { listen, emit } from "@tauri-apps/api/event";
import Settings from "./components/Settings";
import TaskList from "./components/TaskList";
import UnifiedDetail from "./components/UnifiedDetail";
import NotificationContainer from "./components/NotificationContainer";
import { NotificationData } from "./components/Notification";
import Search from "./components/Search";
import KeyboardShortcuts from "./components/KeyboardShortcuts";
import PendingScreenshotPrompt from "./components/PendingScreenshotPrompt";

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
  const [apiKeyConfigured, setApiKeyConfigured] = useState<boolean | null>(null);
  const [isLoading, setIsLoading] = useState(true);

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
    // Load initial data
    const initializeApp = async () => {
      setIsLoading(true);
      await Promise.all([
        loadScreenshots(),
        loadCategories(),
        checkApiKey()
      ]);
      setIsLoading(false);
    };
    initializeApp();

    // Keyboard shortcuts
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't trigger if user is typing in an input/textarea
      const isTyping = (e.target as HTMLElement)?.tagName === 'INPUT' ||
                       (e.target as HTMLElement)?.tagName === 'TEXTAREA' ||
                       (e.target as HTMLElement)?.tagName === 'SELECT';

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
    let focusTimeout: NodeJS.Timeout;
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

      // If this screenshot is currently open in detail view, update it
      try {
        const allScreenshotsData = await invoke<Screenshot[]>("get_screenshots", {
          limit: 10000,
          offset: 0,
        });
        const screenshot = allScreenshotsData.find((s) => s.id === screenshotId);

        if (screenshot && selectedScreenshot && selectedScreenshot.id === screenshotId) {
          console.log("Updating currently open screenshot in detail view");
          setSelectedScreenshot(screenshot);

          // Reload tasks for the screenshot
          const allTasks = await invoke<Task[]>("get_tasks", {
            status: null,
            limit: 100,
            offset: 0,
          });
          const screenshotTasks = allTasks.filter(
            (task) => task.screenshot_id === screenshotId
          );
          setSelectedScreenshotTasks(screenshotTasks);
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

      // Show the task detail modal
      setSelectedTask(task);

      // Also show a notification in the UI
      addNotification({
        title: "Task Reminder",
        message: task.title,
        type: "info",
        details: {
          category: task.category || undefined,
        },
      });
    });

    // Listen for pending screenshot review prompts
    const pendingScreenshotUnlisten = listen("screenshot-pending-review", (event) => {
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
  }, []);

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

  const checkApiKey = async () => {
    try {
      const settings = await invoke<any>("get_settings");
      setApiKeyConfigured(!!settings.openai_api_key);
    } catch (error) {
      console.error("Failed to check API key:", error);
      setApiKeyConfigured(false);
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
    setSelectedTask(task);
  };

  const closeTaskDetail = () => {
    setSelectedTask(null);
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
      alert(`Failed to process screenshot: ${error}`);
    } finally {
      setProcessing(null);
    }
  };

  const deleteSelectedScreenshots = async () => {
    if (selectedScreenshots.size === 0) return;

    if (!confirm(`Delete ${selectedScreenshots.size} screenshot(s)?`)) return;

    try {
      const screenshotIds = Array.from(selectedScreenshots);
      await invoke("delete_screenshots", { screenshotIds });
      await loadScreenshots(); // Refresh list
    } catch (error) {
      console.error("Failed to delete screenshots:", error);
      alert(`Failed to delete screenshots: ${error}`);
    }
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
      <header className="bg-bg-secondary border-b border-border-subtle">
        <div className="px-6 py-4 flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-text-primary">Afterthought</h1>
            <p className="text-sm text-text-tertiary mt-1">
              Screenshots that remember, so you don't have to.
            </p>
          </div>
          <div className="flex items-center gap-4">
            <button
              onClick={() => setShowKeyboardShortcuts(true)}
              className="p-2 text-text-secondary hover:text-text-primary hover:bg-bg-tertiary rounded-lg transition-all group"
              title="Keyboard shortcuts (press '?')"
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
                <rect x="2" y="5" width="20" height="14" rx="2" />
                <line x1="6" y1="10" x2="6" y2="10" />
                <line x1="10" y1="10" x2="10" y2="10" />
                <line x1="14" y1="10" x2="14" y2="10" />
                <line x1="18" y1="10" x2="18" y2="10" />
                <line x1="6" y1="14" x2="6" y2="14" />
                <line x1="10" y1="14" x2="10" y2="14" />
                <line x1="14" y1="14" x2="14" y2="14" />
                <line x1="18" y1="14" x2="18" y2="14" />
                <line x1="8" y1="14" x2="16" y2="14" strokeWidth="3" />
              </svg>
            </button>
            <button
              onClick={() => {
                setShowSettings(true);
                checkApiKey(); // Refresh status when opening settings
              }}
              className="btn-ghost"
            >
              ⚙️ Settings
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
              <p className="text-text-secondary">Loading your screenshots...</p>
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
            <div className="card">
              <div className="pb-4 mb-4 border-b border-border-subtle">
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
                          Your screenshot collection. All captured screenshots are stored here and can be processed with AI to extract text and tasks.
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {bulkSelectMode && selectedScreenshots.size > 0 && (
                      <button
                        onClick={deleteSelectedScreenshots}
                        className="btn-ghost text-sm text-error"
                      >
                        🗑️ Delete ({selectedScreenshots.size})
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
                        <path d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4"></path>
                      </svg>
                    </button>
                    <button
                      onClick={loadScreenshots}
                      className="p-2 text-text-secondary hover:text-text-primary hover:bg-bg-tertiary rounded-lg transition-all"
                      title="Refresh screenshots"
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

              <div>
                {filteredScreenshots.length === 0 ? (
                  <div className="empty-state">
                    <p className="empty-state-title">
                      {categoryFilter ? `No ${categoryFilter} screenshots` : "No screenshots yet"}
                    </p>
                    <p className="empty-state-description">
                      {categoryFilter
                        ? "Try a different category filter"
                        : "Take a screenshot to get started!"}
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
                  <>
                    {/* Grid View */}
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                      {paginatedScreenshots.map((screenshot) => (
                        <div
                          key={screenshot.id}
                          className={`group relative rounded-lg overflow-hidden cursor-pointer transition-all hover:ring-2 hover:ring-accent ${
                            selectedScreenshots.has(screenshot.id) ? 'ring-2 ring-accent' : ''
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
                          <div className="aspect-[4/3] bg-bg-tertiary relative">
                            <img
                              src={convertFileSrc(screenshot.file_path)}
                              alt="Screenshot"
                              className="w-full h-full object-cover"
                              onError={(e) => {
                                e.currentTarget.style.display = 'none';
                                const fallback = document.createElement('div');
                                fallback.className = 'w-full h-full flex items-center justify-center text-text-tertiary text-4xl';
                                fallback.textContent = '📷';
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
                          <div className="bg-bg-elevated p-2 border-t border-border-subtle">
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

                    {/* Pagination Controls */}
                    {totalPages > 1 && (
                      <div className="flex items-center justify-between mt-4 pt-4 border-t border-border-subtle">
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
                  </>
                )}
              </div>
            </div>

            {/* Tasks List */}
            <TaskList />
          </div>
        </div>
        )}
      </main>

      {/* Settings Modal */}
      {showSettings && <Settings onClose={() => {
        setShowSettings(false);
        checkApiKey(); // Refresh API key status when closing settings
      }} />}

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
    </div>
  );
}

export default App;
