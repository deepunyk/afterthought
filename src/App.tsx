import { useEffect, useState } from "react";
import { invoke, convertFileSrc } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import Settings from "./components/Settings";
import TaskList from "./components/TaskList";
import UnifiedDetail from "./components/UnifiedDetail";
import NotificationContainer from "./components/NotificationContainer";
import { NotificationData } from "./components/Notification";

interface Screenshot {
  id: string;
  filename: string;
  file_path: string;
  taken_at: string;
  status: string;
  extracted_text: string | null;
  category: string | null;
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

function App() {
  const [screenshots, setScreenshots] = useState<Screenshot[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null);
  const [isWatching, setIsWatching] = useState(true); // Auto-started by backend
  const [newScreenshotId, setNewScreenshotId] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [processing, setProcessing] = useState<string | null>(null);
  const [processingResult, setProcessingResult] = useState<AnalysisResult | null>(null);
  const [selectedScreenshot, setSelectedScreenshot] = useState<Screenshot | null>(null);
  const [selectedScreenshotTasks, setSelectedScreenshotTasks] = useState<Task[]>([]);
  const [selectedScreenshots, setSelectedScreenshots] = useState<Set<string>>(new Set());
  const [bulkSelectMode, setBulkSelectMode] = useState(false);
  const [screenshotsPage, setScreenshotsPage] = useState(1);
  const [totalScreenshots, setTotalScreenshots] = useState(0);
  const screenshotsPerPage = 10;
  const [categories, setCategories] = useState<CustomCategory[]>([]);
  const [notifications, setNotifications] = useState<NotificationData[]>([]);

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
    loadScreenshots();
    loadCategories();

    // Listen for new screenshot events
    const screenshotUnlisten = listen("screenshot-detected", (event) => {
      console.log("New screenshot detected:", event.payload);
      setNewScreenshotId(event.payload as string);

      // Reset to page 1 and clear filters to see the new screenshot
      // This will trigger the useEffect to reload
      setCategoryFilter(null);
      setScreenshotsPage(1);

      // Force immediate reload in addition to useEffect
      setTimeout(() => loadScreenshots(), 100);

      // Show notification for new screenshot
      addNotification({
        title: "New Screenshot Detected",
        message: "Screenshot is being processed...",
        type: "processing",
      });
    });

    // Listen for screenshot processing completion
    const processingUnlisten = listen("screenshot-processed", async (event) => {
      console.log("🎉 Screenshot processed event received:", event.payload);
      const screenshotId = event.payload as string;

      // Reload both screenshots and tasks
      console.log("Reloading screenshots and tasks...");
      await loadScreenshots();
      // Tasks will reload via their own event listener

      // Fetch screenshot details to show in notification
      try {
        const allScreenshots = await invoke<Screenshot[]>("get_screenshots", {
          limit: 10000,
          offset: 0,
        });
        const screenshot = allScreenshots.find((s) => s.id === screenshotId);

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

          console.log(`✅ Found screenshot: ${screenshot.filename}, tasks: ${screenshotTasks.length}`);

          // Show notification
          addNotification({
            title: "Screenshot Processed",
            message: screenshot.filename,
            type: "success",
            details: {
              category: screenshot.category || undefined,
              tasksCount: screenshotTasks.length,
              extractedText: screenshot.extracted_text || undefined,
            },
          });
        } else {
          console.warn("⚠️ Screenshot not found in database after processing");
        }
      } catch (error) {
        console.error("Failed to fetch screenshot details for notification:", error);
        // Still show a basic notification
        addNotification({
          title: "Screenshot Processed",
          message: "A screenshot has been processed successfully",
          type: "success",
        });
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

    return () => {
      screenshotUnlisten.then((fn) => fn());
      processingUnlisten.then((fn) => fn());
      deleteUnlisten.then((fn) => fn());
      bulkDeleteUnlisten.then((fn) => fn());
      categoriesUnlisten.then((fn) => fn());
    };
  }, []);

  useEffect(() => {
    // Reset to page 1 when category filter changes
    setScreenshotsPage(1);
  }, [categoryFilter]);

  useEffect(() => {
    // Reload when page changes
    loadScreenshots();
  }, [screenshotsPage]);

  const loadScreenshots = async () => {
    try {
      const offset = (screenshotsPage - 1) * screenshotsPerPage;
      const result = await invoke<Screenshot[]>("get_screenshots", {
        limit: screenshotsPerPage,
        offset: offset,
      });
      setScreenshots(result);

      // Get total count for pagination (load all to count, but we could optimize this with a count endpoint)
      const allScreenshots = await invoke<Screenshot[]>("get_screenshots", {
        limit: 10000,
        offset: 0,
      });
      setTotalScreenshots(allScreenshots.length);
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
      // Clear notification after successful processing
      if (newScreenshotId === screenshotId) {
        setNewScreenshotId(null);
      }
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
      work: "badge-work",
      personal: "badge-personal",
      reference: "badge-reference",
      idea: "badge-idea",
      other: "badge-other",
    };
    return colors[category || "other"] || colors.other;
  };

  // Calculate total pages
  const totalPages = Math.ceil(totalScreenshots / screenshotsPerPage);

  // Category counts - dynamically calculated from loaded categories
  const categoryCounts: Record<string, number> = {
    all: screenshots.length,
  };

  // Add counts for each loaded category
  categories.forEach((cat) => {
    categoryCounts[cat.name] = screenshots.filter((s) => s.category === cat.name).length;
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
            {/* Watcher Status & Controls */}
            <button
              onClick={() => setIsWatching(!isWatching)}
              className="flex items-center gap-2 btn-ghost text-xs"
              title={isWatching ? "Stop watching for screenshots" : "Start watching for screenshots"}
            >
              <div
                className={`h-2 w-2 rounded-full ${
                  isWatching ? "bg-success animate-pulse" : "bg-warning"
                }`}
              ></div>
              <span className="text-text-tertiary">
                {isWatching ? "Watching" : "Stopped"}
              </span>
            </button>
            <button
              onClick={() => setShowSettings(true)}
              className="btn-ghost"
            >
              ⚙️ Settings
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 overflow-auto p-6">
        <div className="max-w-7xl mx-auto space-y-6">
          {/* New Screenshot Notification */}
          {newScreenshotId && (
            <div className="p-3 bg-success-bg border border-success/20 rounded-lg">
              <p className="text-sm text-success">
                ✨ New screenshot detected! ID: {newScreenshotId.substring(0, 8)}...
              </p>
            </div>
          )}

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
                    <span
                      className="text-text-tertiary text-sm cursor-help"
                      title="Your screenshot collection. All captured screenshots are stored here and can be processed with AI to extract text and tasks."
                    >
                      ℹ️
                    </span>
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
                      className={`btn-ghost text-sm ${bulkSelectMode ? 'bg-accent/10' : ''}`}
                    >
                      {bulkSelectMode ? "Cancel" : "Select"}
                    </button>
                    <button
                      onClick={loadScreenshots}
                      className="btn-ghost text-sm"
                    >
                      Refresh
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
                {screenshots.length === 0 ? (
                  <div className="empty-state">
                    <p className="empty-state-title">No screenshots yet</p>
                    <p className="empty-state-description">Take a screenshot to get started!</p>
                    <div className="mt-4 text-xs text-text-tertiary">
                      <p>Press Win + PrtScn and save to:</p>
                      <code className="bg-bg-tertiary px-2 py-1 rounded mt-1 inline-block">
                        Pictures\Screenshots
                      </code>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="space-y-3">
                      {screenshots.map((screenshot) => (
                      <div
                        key={screenshot.id}
                        className={`border border-border-subtle rounded-lg p-4 hover:bg-surface-hover transition-all cursor-pointer ${
                          selectedScreenshots.has(screenshot.id) ? 'bg-accent/5 border-accent' : ''
                        }`}
                        onClick={() => !bulkSelectMode && openScreenshotDetail(screenshot)}
                      >
                        <div className="flex items-start gap-3">
                          {/* Checkbox (in bulk select mode) */}
                          {bulkSelectMode && (
                            <input
                              type="checkbox"
                              checked={selectedScreenshots.has(screenshot.id)}
                              onChange={() => toggleScreenshotSelection(screenshot.id)}
                              onClick={(e) => e.stopPropagation()}
                              className="mt-6 w-4 h-4"
                            />
                          )}

                          {/* Screenshot Thumbnail */}
                          <div
                            className="flex-shrink-0 w-20 h-20 bg-bg-tertiary rounded-lg overflow-hidden"
                            title="Click to view details"
                          >
                            <img
                              src={convertFileSrc(screenshot.file_path)}
                              alt={screenshot.filename}
                              className="w-full h-full object-cover"
                              onError={(e) => {
                                // Fallback if image fails to load
                                e.currentTarget.style.display = 'none';
                                e.currentTarget.parentElement!.innerHTML = '<div class="w-full h-full flex items-center justify-center text-text-tertiary text-xs">📷</div>';
                              }}
                            />
                          </div>

                          {/* Screenshot Info */}
                          <div className="flex-1 min-w-0 flex items-start justify-between gap-3">
                            <div className="flex-1 min-w-0">
                              <p className="font-medium text-text-primary truncate">
                                {screenshot.filename}
                              </p>
                              <p className="text-sm text-text-tertiary mt-1">
                                {new Date(screenshot.taken_at).toLocaleString()}
                              </p>
                              {screenshot.category && (
                                <span
                                  className={`inline-block mt-2 ${getCategoryBadgeColor(
                                    screenshot.category
                                  )}`}
                                >
                                  {screenshot.category}
                                </span>
                              )}
                            </div>
                            <div className="flex flex-col items-end gap-2">
                              <span
                                className={`px-2 py-1 text-xs rounded whitespace-nowrap font-medium ${
                                  screenshot.status === "processed"
                                    ? "badge-success"
                                    : screenshot.status === "processing"
                                    ? "badge-info"
                                    : "badge-warning"
                                }`}
                              >
                                {screenshot.status === "pending_ai" ? "pending" : screenshot.status}
                              </span>
                              {screenshot.status === "pending_ai" && (
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    processScreenshot(screenshot.id);
                                  }}
                                  disabled={processing === screenshot.id}
                                  className="btn-primary text-xs disabled:opacity-50"
                                >
                                  {processing === screenshot.id ? "Processing..." : "Process"}
                                </button>
                              )}
                            </div>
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
      </main>

      {/* Settings Modal */}
      {showSettings && <Settings onClose={() => setShowSettings(false)} />}

      {/* Unified Detail Modal */}
      {selectedScreenshot && (
        <UnifiedDetail
          screenshot={selectedScreenshot}
          tasks={selectedScreenshotTasks}
          onClose={closeScreenshotDetail}
        />
      )}

      {/* Notification Container */}
      <NotificationContainer
        notifications={notifications}
        onDismiss={dismissNotification}
      />
    </div>
  );
}

export default App;
