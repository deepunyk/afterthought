import { useState, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { emit } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import ColorPicker from "./ColorPicker";
import ConfirmDialog from "./ConfirmDialog";

interface SettingsData {
  id: number;
  openai_api_key: string | null;
  openai_model: string;
  watched_folders: string;
  user_identifiers: string | null;
  auto_process: boolean;
  notifications_enabled: boolean;
  onboarding_completed: boolean;
  snipping_shortcut: string;
  snipping_folder: string | null;
  created_at: string;
  updated_at: string;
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

// Predefined color palette for random selection
const COLOR_PALETTE = [
  "#6b7280", "#ef4444", "#f97316", "#f59e0b", "#eab308", "#84cc16",
  "#10b981", "#059669", "#14b8a6", "#06b6d4", "#0ea5e9", "#3b82f6",
  "#6366f1", "#8b5cf6", "#a855f7", "#d946ef", "#ec4899", "#f43f5e"
];

// Function to get a random color from the palette
const getRandomColor = () => {
  return COLOR_PALETTE[Math.floor(Math.random() * COLOR_PALETTE.length)];
};

const normalizeUserIdentifiers = (value: string) => {
  return value
    .split(/[\n,;]+/)
    .map((identifier) => identifier.trim())
    .filter(Boolean)
    .join("\n");
};

interface SettingsProps {
  onClose: () => void;
  onReplayOnboarding?: () => void;
}

export default function Settings({ onClose, onReplayOnboarding }: SettingsProps) {
  const [settings, setSettings] = useState<SettingsData | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [selectedModel, setSelectedModel] = useState("gpt-5.4-nano");
  const [showKey, setShowKey] = useState(false);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [validating, setValidating] = useState(false);
  const [userIdentifiers, setUserIdentifiers] = useState("");
  const [savedUserIdentifiers, setSavedUserIdentifiers] = useState("");
  const [savingUserIdentifiers, setSavingUserIdentifiers] = useState(false);

  // Custom categories state
  const [categories, setCategories] = useState<CustomCategory[]>([]);
  const [editingCategory, setEditingCategory] = useState<CustomCategory | null>(null);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [newCategoryPrompt, setNewCategoryPrompt] = useState("");
  const [newCategoryCreatesTasks, setNewCategoryCreatesTasks] = useState(false);
  const [newCategoryColor, setNewCategoryColor] = useState(getRandomColor());
  const [showAddCategory, setShowAddCategory] = useState(false);

  // Clear data state
  const [clearingData, setClearingData] = useState(false);

  // Watched folders state
  const [watchedFolders, setWatchedFolders] = useState<string[]>([]);

  // Snipping shortcut state
  const [snippingShortcut, setSnippingShortcut] = useState("Ctrl+Alt+S");
  const [editingShortcut, setEditingShortcut] = useState(false);
  const [newShortcut, setNewShortcut] = useState("");
  const [shortcutError, setShortcutError] = useState<string | null>(null);

  // Snipping folder state
  const [snippingFolder, setSnippingFolder] = useState<string | null>(null);

  // Confirm dialog state
  const [confirmDialog, setConfirmDialog] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
    variant?: "default" | "danger" | "warning";
  }>({
    isOpen: false,
    title: "",
    message: "",
    onConfirm: () => {},
    variant: "default",
  });

  useEffect(() => {
    loadSettings();
    loadCategories();
  }, []);

  // Handle ESC key press
  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        // Don't close Settings if a confirm dialog is open
        if (confirmDialog.isOpen) {
          return;
        }
        e.preventDefault();
        e.stopPropagation(); // Prevent ESC from propagating to parent components
        onClose();
      }
    };

    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [onClose, confirmDialog.isOpen]);

  const loadSettings = async () => {
    try {
      const result = await invoke<SettingsData>("get_settings");
      setSettings(result);
      if (result.openai_api_key) {
        setApiKey(result.openai_api_key);
      }
      setSelectedModel(result.openai_model || "gpt-5.4-nano");
      const normalizedIdentifiers = normalizeUserIdentifiers(result.user_identifiers || "");
      setUserIdentifiers(normalizedIdentifiers);
      setSavedUserIdentifiers(normalizedIdentifiers);
      setSnippingShortcut(result.snipping_shortcut || "Ctrl+Alt+S");
      setSnippingFolder(result.snipping_folder || null);
      // Parse watched folders from JSON
      try {
        let folders = JSON.parse(result.watched_folders || "[]");

        // If no folders configured, add the default folder
        if (folders.length === 0) {
          const defaultFolder = await invoke<string | null>("get_default_watched_folder");
          if (defaultFolder) {
            folders = [defaultFolder];
            // Save to database
            await invoke("update_settings", {
              apiKey: null,
              watchedFolders: JSON.stringify(folders),
            });
          }
        }

        setWatchedFolders(folders);
      } catch (e) {
        console.error("Failed to parse watched folders:", e);
        setWatchedFolders([]);
      }
    } catch (error) {
      console.error("Failed to load settings:", error);
      setMessage({ type: "error", text: "Failed to load settings" });
    }
  };

  const handleModelChange = async (model: string) => {
    setSelectedModel(model);
    try {
      await invoke("update_settings", {
        apiKey: null,
        openaiModel: model,
        watchedFolders: null,
      });
      setMessage({ type: "success", text: `Model changed to ${model}` });
    } catch (error) {
      console.error("Failed to update model:", error);
      setMessage({ type: "error", text: `Failed to update model: ${error}` });
    }
  };

  const testApiKey = async () => {
    if (!apiKey.trim()) {
      setMessage({ type: "error", text: "Enter an API key first" });
      return;
    }

    setValidating(true);
    setMessage(null);

    try {
      // Validate API key format first
      const isValidFormat = await invoke<boolean>("validate_api_key", { apiKey });
      if (!isValidFormat) {
        setMessage({ type: "error", text: "Invalid API key format (should start with 'sk-')" });
        setValidating(false);
        return;
      }

      // Make an actual API call to OpenAI to test the key
      const isValid = await invoke<boolean>("test_api_key", { apiKey });
      if (isValid) {
        // Auto-save if valid
        await invoke("update_settings", {
          apiKey,
          openaiModel: null,
          watchedFolders: null,
        });
        await loadSettings();
        setMessage({ type: "success", text: "✅ API key is valid and saved! Successfully connected to OpenAI." });
      } else {
        setMessage({ type: "error", text: "❌ Invalid API key. Please check your key and try again." });
      }
    } catch (error) {
      setMessage({ type: "error", text: `❌ Validation failed: ${error}` });
    } finally {
      setValidating(false);
    }
  };

  const loadCategories = async () => {
    try {
      const result = await invoke<CustomCategory[]>("get_custom_categories");
      setCategories(result);
    } catch (error) {
      console.error("Failed to load categories:", error);
      setMessage({ type: "error", text: "Failed to load categories" });
    }
  };

  const handleAddFolder = async () => {
    try {
      const selected = await open({
        directory: true,
        multiple: false,
        title: "Select a folder to watch",
      });

      if (selected && typeof selected === "string") {
        // Check if folder is already in the list
        if (watchedFolders.includes(selected)) {
          setMessage({ type: "error", text: "This folder is already being watched" });
          return;
        }

        const newFolders = [...watchedFolders, selected];
        setWatchedFolders(newFolders);

        // Save to database
        await invoke("update_settings", {
          apiKey: null,
          openaiModel: null,
          watchedFolders: JSON.stringify(newFolders),
        });

        setMessage({ type: "success", text: "Folder added successfully!" });

        // Emit event to notify watcher to restart
        await emit("watched-folders-updated");
      }
    } catch (error) {
      console.error("Failed to add folder:", error);
      setMessage({ type: "error", text: `Failed to add folder: ${error}` });
    }
  };

  const handleRemoveFolder = async (folderPath: string) => {
    // Prevent removing the last folder
    if (watchedFolders.length <= 1) {
      setMessage({ type: "error", text: "At least one folder needs to be watched." });
      return;
    }

    try {
      const newFolders = watchedFolders.filter((f) => f !== folderPath);
      setWatchedFolders(newFolders);

      // Save to database
      await invoke("update_settings", {
        apiKey: null,
        openaiModel: null,
        watchedFolders: JSON.stringify(newFolders),
      });

      setMessage({ type: "success", text: "Folder removed successfully!" });

      // Emit event to notify watcher to restart
      await emit("watched-folders-updated");
    } catch (error) {
      console.error("Failed to remove folder:", error);
      setMessage({ type: "error", text: `Failed to remove folder: ${error}` });
    }
  };

  const handleUpdateShortcut = async () => {
    if (!newShortcut.trim()) {
      setShortcutError("Shortcut cannot be empty");
      return;
    }

    try {
      await invoke("update_snipping_shortcut", {
        newShortcut: newShortcut.trim(),
      });

      setSnippingShortcut(newShortcut.trim());
      setEditingShortcut(false);
      setShortcutError(null);
      setMessage({ type: "success", text: "Snipping shortcut updated successfully!" });
    } catch (error) {
      console.error("Failed to update shortcut:", error);
      setShortcutError(String(error));
    }
  };

  const handleCancelShortcutEdit = () => {
    setNewShortcut("");
    setEditingShortcut(false);
    setShortcutError(null);
  };

  const handleSelectSnippingFolder = async () => {
    try {
      const selected = await open({
        directory: true,
        multiple: false,
        title: "Select Snipping Folder",
      });

      if (selected) {
        const folderPath = Array.isArray(selected) ? selected[0] : selected;

        // Update in database
        await invoke("update_snipping_folder", {
          newFolder: folderPath,
        });

        setSnippingFolder(folderPath);
        setMessage({ type: "success", text: "Snipping folder updated successfully!" });
      }
    } catch (error) {
      console.error("Failed to select snipping folder:", error);
      setMessage({ type: "error", text: `Failed to update snipping folder: ${error}` });
    }
  };

  const handleClearSnippingFolder = async () => {
    try {
      await invoke("update_snipping_folder", {
        newFolder: null,
      });

      setSnippingFolder(null);
      setMessage({ type: "success", text: "Snipping folder cleared. Will use first watched folder." });
    } catch (error) {
      console.error("Failed to clear snipping folder:", error);
      setMessage({ type: "error", text: `Failed to clear snipping folder: ${error}` });
    }
  };

  const handleSaveUserIdentifiers = async () => {
    const normalizedIdentifiers = normalizeUserIdentifiers(userIdentifiers);

    setSavingUserIdentifiers(true);
    try {
      await invoke("update_settings", {
        apiKey: null,
        openaiModel: null,
        watchedFolders: null,
        userIdentifiers: normalizedIdentifiers,
      });

      setUserIdentifiers(normalizedIdentifiers);
      setSavedUserIdentifiers(normalizedIdentifiers);
      setSettings((prev) => prev ? { ...prev, user_identifiers: normalizedIdentifiers } : prev);
      setMessage({ type: "success", text: "Task generation context updated." });
    } catch (error) {
      console.error("Failed to update user identifiers:", error);
      setMessage({ type: "error", text: `Failed to update task generation context: ${error}` });
    } finally {
      setSavingUserIdentifiers(false);
    }
  };

  const handleResetUserIdentifiers = () => {
    setUserIdentifiers(savedUserIdentifiers);
  };

  const userIdentifiersDirty = normalizeUserIdentifiers(userIdentifiers) !== savedUserIdentifiers;
  const savedIdentifiersCount = savedUserIdentifiers ? savedUserIdentifiers.split("\n").length : 0;

  const handleAddCategory = async () => {
    if (!newCategoryName.trim() || !newCategoryPrompt.trim()) {
      setMessage({ type: "error", text: "Category name and prompt are required" });
      return;
    }

    try {
      await invoke("add_custom_category", {
        name: newCategoryName.trim().toLowerCase(),
        prompt: newCategoryPrompt.trim(),
        createsTasks: newCategoryCreatesTasks,
        color: newCategoryColor,
      });
      setMessage({ type: "success", text: "Category added successfully!" });
      setNewCategoryName("");
      setNewCategoryPrompt("");
      setNewCategoryCreatesTasks(false);
      setNewCategoryColor(getRandomColor()); // Get a new random color for next category
      setShowAddCategory(false);
      await loadCategories();
      // Emit event to notify other components
      await emit("categories-updated");
    } catch (error) {
      console.error("Failed to add category:", error);
      setMessage({ type: "error", text: `Failed to add category: ${error}` });
    }
  };

  const handleUpdateCategory = async () => {
    if (!editingCategory) return;

    try {
      await invoke("update_custom_category", {
        id: editingCategory.id,
        name: editingCategory.name.trim().toLowerCase(),
        prompt: editingCategory.prompt.trim(),
        createsTasks: editingCategory.creates_tasks,
        color: editingCategory.color,
      });
      setMessage({ type: "success", text: "Category updated successfully!" });
      setEditingCategory(null);
      await loadCategories();
      // Emit event to notify other components
      await emit("categories-updated");
    } catch (error) {
      console.error("Failed to update category:", error);
      setMessage({ type: "error", text: `Failed to update category: ${error}` });
    }
  };

  const handleDeleteCategory = async (id: number) => {
    setConfirmDialog({
      isOpen: true,
      title: "Delete Category",
      message: "Are you sure you want to delete this category?\nThis action cannot be undone.",
      variant: "danger",
      onConfirm: async () => {
        try {
          await invoke("delete_custom_category", { id });
          setMessage({ type: "success", text: "Category deleted successfully!" });
          await loadCategories();
          // Emit event to notify other components
          await emit("categories-updated");
          setConfirmDialog(prev => ({ ...prev, isOpen: false }));
        } catch (error) {
          console.error("Failed to delete category:", error);
          setMessage({ type: "error", text: `Failed to delete category: ${error}` });
          setConfirmDialog(prev => ({ ...prev, isOpen: false }));
        }
      },
    });
  };

  const handleClearAllData = async () => {
    setConfirmDialog({
      isOpen: true,
      title: "Clear All Data",
      message: "WARNING: This will permanently delete ALL images and tasks from your database.\nThis action CANNOT be undone!\n\nAre you sure you want to continue?",
      variant: "danger",
      onConfirm: () => {
        // Show second confirmation
        setConfirmDialog({
          isOpen: true,
          title: "Final Warning",
          message: "This is your final warning. All data will be permanently deleted.\n\nClick Delete to proceed with deletion.",
          variant: "danger",
          onConfirm: async () => {
            setClearingData(true);
            setMessage(null);
            setConfirmDialog(prev => ({ ...prev, isOpen: false }));

            try {
              await invoke("clear_all_data");
              setMessage({ type: "success", text: "✅ All data has been cleared successfully!" });

              // Emit event to refresh UI
              await emit("data-cleared");
            } catch (error) {
              console.error("Failed to clear data:", error);
              setMessage({ type: "error", text: `Failed to clear data: ${error}` });
            } finally {
              setClearingData(false);
            }
          },
        });
      },
    });
  };

  return (
    <div
      className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-50"
      onClick={onClose}
    >
      <div
        className="bg-bg-elevated border border-border-emphasis rounded-2xl shadow-modal max-w-2xl w-full mx-4 max-h-[90vh] overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="border-b border-border-subtle px-6 py-4 flex items-center justify-between">
          <h2 className="text-xl font-semibold text-text-primary">Settings</h2>
          <button
            onClick={onClose}
            className="text-text-tertiary hover:text-text-primary text-2xl leading-none transition-colors"
          >
            ×
          </button>
        </div>

        {/* Status Message - Sticky at top */}
        {message && (
          <div className="sticky top-0 z-10 px-6 pt-4">
            <div
              className={`p-4 rounded-lg border shadow-lg ${
                message.type === "success"
                  ? "bg-success-bg border-success/20 text-success"
                  : "bg-error-bg border-error/20 text-error"
              }`}
            >
              {message.text}
            </div>
          </div>
        )}

        {/* Content (scrollable) */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-6">
          {/* API Key Section */}
          <div>
            <h3 className="text-lg font-medium text-text-primary mb-4">OpenAI API Configuration</h3>

            <div className="space-y-4">
              <div>
                <label htmlFor="apiKey" className="block text-sm font-medium text-text-secondary mb-2">
                  OpenAI API Key
                </label>
                <div className="flex gap-2">
                  <div className="flex-1 relative">
                    <input
                      type={showKey ? "text" : "password"}
                      id="apiKey"
                      value={apiKey}
                      onChange={(e) => setApiKey(e.target.value)}
                      placeholder="sk-..."
                      className="input"
                    />
                  </div>
                  <button
                    onClick={() => setShowKey(!showKey)}
                    className="btn-secondary"
                    title={showKey ? "Hide" : "Show"}
                  >
                    {showKey ? "👁️" : "👁️‍🗨️"}
                  </button>
                </div>
              </div>

              <div className="flex gap-2">
                <button
                  onClick={testApiKey}
                  disabled={validating || !apiKey.trim()}
                  className="btn-primary disabled:opacity-50 disabled:cursor-not-allowed"
                  title="Test your API key by making a real call to OpenAI and save if valid"
                >
                  {validating ? "Testing with OpenAI..." : "🔑 Test & Save API Key"}
                </button>
              </div>

              {/* Model Selection */}
              <div>
                <label htmlFor="model" className="block text-sm font-medium text-text-secondary mb-2">
                  AI Model
                </label>
                <select
                  id="model"
                  value={selectedModel}
                  onChange={(e) => handleModelChange(e.target.value)}
                  className="input-select"
                >
                  <option value="gpt-5.4-nano">GPT-5.4 Nano (Recommended)</option>
                  <option value="gpt-5.4-mini">GPT-5.4 Mini</option>
                  <option value="gpt-4o-mini">GPT-4o Mini</option>
                  <option value="gpt-4.1-mini">GPT-4.1 Mini</option>
                </select>
                <p className="text-xs text-text-tertiary mt-2">
                  {selectedModel === "gpt-5.4-nano" && "Best fit for this app: OpenAI's latest cheapest GPT-5.4-class model for simple, high-volume vision tasks. $0.20/1M input, $1.25/1M output."}
                  {selectedModel === "gpt-5.4-mini" && "Use this if your screenshots are messier or need stronger reasoning for summaries and task extraction. $0.75/1M input, $4.50/1M output."}
                  {selectedModel === "gpt-4o-mini" && "Older low-cost fallback if you want to stay on the 4o family."}
                  {selectedModel === "gpt-4.1-mini" && "Older mini fallback with solid multimodal performance and lower cost than GPT-5.4 Mini."}
                </p>
              </div>
            </div>
          </div>

          {/* Info Section */}
          <div className="bg-info-bg border border-info/20 rounded-lg p-4">
            <h4 className="text-sm font-medium text-info mb-2">How it works</h4>
            <ul className="text-sm text-text-secondary space-y-1 list-disc list-inside">
              <li>Your API key is stored securely on your device</li>
              <li>`GPT-5.4 Nano` is the recommended default for screenshot OCR, categorization, and single-task extraction</li>
              <li>Switch to `GPT-5.4 Mini` if you want stronger reasoning on harder screenshots</li>
              <li>Cost depends on screenshot size and output length, not just model choice</li>
              <li>Processing usually completes within a few seconds per image</li>
            </ul>
          </div>

          <div className="pt-4 border-t border-border-subtle">
            <div className="flex items-center justify-between gap-3 mb-3">
              <div>
                <h3 className="text-lg font-medium text-text-primary">Task Generation Context</h3>
                <p className="text-xs text-text-tertiary mt-1">
                  Add your names, emails, or handles so task titles mention the right counterpart.
                </p>
              </div>
              {!userIdentifiersDirty && savedIdentifiersCount > 0 && (
                <span className="text-xs text-text-secondary bg-bg-tertiary border border-border-subtle rounded-full px-2.5 py-1 whitespace-nowrap">
                  {savedIdentifiersCount} saved
                </span>
              )}
            </div>

            <div className="bg-bg-tertiary border border-border-subtle rounded-lg p-4">
              <label htmlFor="userIdentifiers" className="block text-sm font-medium text-text-secondary mb-2">
                Your identifiers
              </label>
              <textarea
                id="userIdentifiers"
                value={userIdentifiers}
                onChange={(e) => setUserIdentifiers(e.target.value)}
                placeholder={"Deepak\nDeepak Nayak\ndeepak@clearfeed.ai"}
                rows={1}
                className="input min-h-[44px]"
              />
              <div className="mt-2 flex items-center justify-between gap-3">
                <details className="text-xs text-text-tertiary">
                  <summary className="cursor-pointer select-none hover:text-text-secondary">
                    What should go here?
                  </summary>
                  <p className="mt-2 leading-relaxed">
                    Add one identifier per line, or separate them with commas. Include display names, email addresses, Slack names, or other aliases that may refer to you in screenshots.
                  </p>
                </details>
                {userIdentifiersDirty && (
                  <div className="flex gap-2">
                    <button
                      onClick={handleResetUserIdentifiers}
                      className="btn-secondary text-sm"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={handleSaveUserIdentifiers}
                      disabled={savingUserIdentifiers}
                      className="btn-primary text-sm disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {savingUserIdentifiers ? "Saving..." : "Save Context"}
                    </button>
                  </div>
                )}
              </div>
              {!userIdentifiersDirty && savedIdentifiersCount === 0 && (
                <p className="text-xs text-text-tertiary mt-2">
                  Optional, but useful for chat screenshots and request threads.
                </p>
              )}
            </div>
          </div>

          {/* Snipping Tool Section */}
          <div className="pt-4 border-t border-border-subtle">
            <h3 className="text-lg font-medium text-text-primary mb-4">Snipping Tool</h3>
            <p className="text-sm text-text-tertiary mb-4">
              Capture custom screen regions on-demand using the built-in snipping tool.
            </p>

            {/* Shortcut Configuration */}
            <div className="mb-4">
              <label className="block text-sm font-medium text-text-secondary mb-2">
                Keyboard Shortcut
              </label>

              {!editingShortcut ? (
                <div className="bg-bg-tertiary border border-border-subtle rounded-lg p-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      {snippingShortcut.split('+').map((key, index) => (
                        <span key={index} className="flex items-center gap-2">
                          {index > 0 && <span className="text-text-tertiary">+</span>}
                          <kbd className="px-2 py-1 text-xs font-semibold text-text-primary bg-bg-primary border border-border-subtle rounded">
                            {key.trim()}
                          </kbd>
                        </span>
                      ))}
                    </div>
                    <button
                      onClick={() => {
                        setEditingShortcut(true);
                        setNewShortcut(snippingShortcut);
                      }}
                      className="btn-secondary text-xs"
                    >
                      Change
                    </button>
                  </div>
                  <p className="text-xs text-text-tertiary mt-2">
                    Opens the snipping overlay. Drag to select a region, then release to capture. Press ESC to cancel.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newShortcut}
                      onChange={(e) => setNewShortcut(e.target.value)}
                      placeholder="e.g., Ctrl+Alt+S"
                      className="input flex-1"
                    />
                    <button
                      onClick={handleUpdateShortcut}
                      className="btn-primary"
                    >
                      Save
                    </button>
                    <button
                      onClick={handleCancelShortcutEdit}
                      className="btn-secondary"
                    >
                      Cancel
                    </button>
                  </div>
                  {shortcutError && (
                    <p className="text-xs text-error">{shortcutError}</p>
                  )}
                  <p className="text-xs text-text-tertiary">
                    Examples: Ctrl+Alt+S, Ctrl+Shift+X, Win+Shift+A
                  </p>
                </div>
              )}
            </div>

            {/* Snipping Folder Configuration */}
            <div className="mb-4">
              <label className="block text-sm font-medium text-text-secondary mb-2">
                Save Location
              </label>

              <div className="bg-bg-tertiary border border-border-subtle rounded-lg p-4">
                <div className="flex items-center justify-between mb-2">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm text-text-primary truncate">
                      {snippingFolder || "Using first watched folder"}
                    </p>
                    {snippingFolder && (
                      <p className="text-xs text-text-tertiary mt-1">Custom snipping folder</p>
                    )}
                    {!snippingFolder && (
                      <p className="text-xs text-text-tertiary mt-1">
                        {watchedFolders.length > 0 ? watchedFolders[0] : "No watched folders configured"}
                      </p>
                    )}
                  </div>
                  <div className="flex gap-2 ml-4">
                    <button
                      onClick={handleSelectSnippingFolder}
                      className="btn-secondary text-xs whitespace-nowrap"
                    >
                      {snippingFolder ? "Change" : "Set Custom"}
                    </button>
                    {snippingFolder && (
                      <button
                        onClick={handleClearSnippingFolder}
                        className="btn-secondary text-xs"
                        title="Use first watched folder instead"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>
                <p className="text-xs text-text-tertiary">
                  Choose a specific folder for snipping tool captures, or leave unset to use your first watched folder.
                </p>
              </div>
            </div>

            <div className="bg-info-bg border border-info/20 rounded-lg p-3">
              <p className="text-xs text-text-secondary">
                💡 Screenshots captured with the snipping tool are automatically saved and processed by AI.
              </p>
            </div>
          </div>

          {/* Help & Getting Started */}
          {onReplayOnboarding && (
            <div className="pt-4 border-t border-border-subtle">
              <h3 className="text-lg font-medium text-text-primary mb-4">Help & Getting Started</h3>
              <p className="text-sm text-text-tertiary mb-4">
                Need a refresher? Replay the onboarding guide to learn about Afterthought's features and how to use them.
              </p>
              <button
                onClick={() => {
                  onReplayOnboarding();
                  onClose();
                }}
                className="btn-secondary text-sm w-full flex items-center justify-center gap-2"
              >
                <svg className="w-4 h-4" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                  <path d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
                </svg>
                Replay Onboarding Guide
              </button>
            </div>
          )}

          {/* Watched Folders Section */}
          <div className="pt-4 border-t border-border-subtle">
            <h3 className="text-lg font-medium text-text-primary mb-4">Watched Folders</h3>
            <p className="text-sm text-text-tertiary mb-4">
              Manage folders to monitor for new images. The app automatically detects and processes image files (PNG, JPG, JPEG, BMP, GIF, WebP) from these locations. You can add multiple folders and remove any folder, including the default one.
            </p>

            {/* Folders List */}
            {watchedFolders.length > 0 ? (
              <div className="space-y-2 mb-4">
                {watchedFolders.map((folder, index) => (
                  <div
                    key={index}
                    className="group flex items-center justify-between gap-3 p-3 border border-border-subtle rounded-lg bg-bg-tertiary hover:bg-bg-secondary hover:border-border transition-all"
                  >
                    <div className="flex items-center gap-3 flex-1 min-w-0">
                      <svg className="w-5 h-5 text-text-tertiary flex-shrink-0" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                        <path d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z"></path>
                      </svg>
                      <span className="text-sm text-text-secondary truncate font-mono" title={folder}>
                        {folder}
                      </span>
                    </div>
                    <button
                      onClick={() => handleRemoveFolder(folder)}
                      disabled={watchedFolders.length <= 1}
                      className="p-1.5 hover:bg-error/10 rounded transition-colors text-text-tertiary hover:text-error flex-shrink-0 opacity-0 group-hover:opacity-100 disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-text-tertiary"
                      title={watchedFolders.length <= 1 ? "At least one folder needs to be watched" : "Remove folder"}
                    >
                      <svg className="w-4 h-4" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                        <path d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"></path>
                      </svg>
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="mb-4 p-4 border border-border-subtle rounded-lg bg-bg-tertiary text-center">
                <p className="text-sm text-text-tertiary">
                  No folders configured. Add a folder to start watching for images.
                </p>
              </div>
            )}

            {/* Add Folder Button */}
            <button
              onClick={handleAddFolder}
              className="btn-secondary text-sm w-full flex items-center justify-center gap-2"
            >
              <svg className="w-4 h-4" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                <path d="M12 4v16m8-8H4"></path>
              </svg>
              Add Folder to Watch
            </button>
          </div>

          {/* Custom Categories Section */}
          <div className="pt-4 border-t border-border-subtle">
            <h3 className="text-lg font-medium text-text-primary mb-4">Custom Categories</h3>
            <p className="text-sm text-text-tertiary mb-4">
              Organize images to match your workflow. Write detailed prompts to help AI understand each category, then enable automatic task creation for items that need follow-up.
            </p>

            {/* Categories List */}
            <div className="space-y-2 mb-4">
              {categories.map((category) => (
                <div
                  key={category.id}
                  className="group border border-border-subtle rounded-lg p-3 bg-bg-tertiary hover:bg-bg-secondary hover:border-border transition-all"
                >
                  {editingCategory?.id === category.id ? (
                    // Edit mode
                    <div className="space-y-3">
                      <input
                        type="text"
                        value={editingCategory.name}
                        onChange={(e) =>
                          setEditingCategory({ ...editingCategory, name: e.target.value })
                        }
                        className="input text-sm"
                        placeholder="Category name"
                        autoFocus
                      />
                      <textarea
                        value={editingCategory.prompt}
                        onChange={(e) =>
                          setEditingCategory({ ...editingCategory, prompt: e.target.value })
                        }
                        className="input text-sm min-h-[60px]"
                        placeholder="Prompt describing this category..."
                      />
                      <ColorPicker
                        label="Category Color"
                        value={editingCategory.color}
                        onChange={(color) =>
                          setEditingCategory({ ...editingCategory, color })
                        }
                      />
                      <label className="flex items-center gap-2 text-sm cursor-pointer">
                        <input
                          type="checkbox"
                          checked={editingCategory.creates_tasks}
                          onChange={(e) =>
                            setEditingCategory({
                              ...editingCategory,
                              creates_tasks: e.target.checked,
                            })
                          }
                          className="w-4 h-4 cursor-pointer"
                        />
                        <span className="text-text-secondary">Create tasks for this category</span>
                      </label>
                      <div className="flex gap-2">
                        <button onClick={handleUpdateCategory} className="btn-primary text-sm flex-1">
                          Save Changes
                        </button>
                        <button
                          onClick={() => setEditingCategory(null)}
                          className="btn-secondary text-sm"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    // View mode
                    <div className="flex items-start justify-between gap-3">
                      <div
                        className="flex-1 cursor-pointer"
                        onClick={() => setEditingCategory(category)}
                        title="Click to edit"
                      >
                        <div className="flex items-center gap-2 mb-1">
                          <div
                            className="w-3 h-3 rounded-full flex-shrink-0 ring-1 ring-border-subtle"
                            style={{ backgroundColor: category.color }}
                            title="Category color"
                          />
                          <span className="font-medium text-text-primary capitalize text-sm">
                            {category.name}
                          </span>
                          {category.creates_tasks && (
                            <span className="px-2 py-0.5 text-[10px] rounded-full bg-success/10 text-success border border-success/20 font-medium">
                              Creates Tasks
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-text-secondary leading-relaxed pl-5">{category.prompt}</p>
                      </div>

                      {/* Actions - visible on hover */}
                      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingCategory(category);
                          }}
                          className="p-1.5 hover:bg-bg-elevated rounded transition-colors text-text-tertiary hover:text-accent"
                          title="Edit category"
                        >
                          <svg className="w-4 h-4" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                            <path d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"></path>
                          </svg>
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteCategory(category.id);
                          }}
                          className="p-1.5 hover:bg-error/10 rounded transition-colors text-text-tertiary hover:text-error"
                          title="Delete category"
                        >
                          <svg className="w-4 h-4" fill="none" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24" stroke="currentColor">
                            <path d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"></path>
                          </svg>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Add New Category */}
            {showAddCategory ? (
              <div className="border border-border-emphasis rounded-lg p-3 bg-bg-secondary space-y-3">
                <input
                  type="text"
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  className="input text-sm"
                  placeholder="Category name (e.g., 'meetings', 'receipts')"
                />
                <textarea
                  value={newCategoryPrompt}
                  onChange={(e) => setNewCategoryPrompt(e.target.value)}
                  className="input text-sm min-h-[60px]"
                  placeholder="Describe what this category includes..."
                />
                <ColorPicker
                  label="Category Color"
                  value={newCategoryColor}
                  onChange={setNewCategoryColor}
                />
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={newCategoryCreatesTasks}
                    onChange={(e) => setNewCategoryCreatesTasks(e.target.checked)}
                    className="w-4 h-4"
                  />
                  <span className="text-text-secondary">Create tasks for this category</span>
                </label>
                <div className="flex gap-2">
                  <button onClick={handleAddCategory} className="btn-primary text-xs">
                    Add Category
                  </button>
                  <button
                    onClick={() => {
                      setShowAddCategory(false);
                      setNewCategoryName("");
                      setNewCategoryPrompt("");
                      setNewCategoryCreatesTasks(false);
                      setNewCategoryColor(getRandomColor());
                    }}
                    className="btn-secondary text-xs"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <button
                onClick={() => setShowAddCategory(true)}
                className="btn-secondary text-sm w-full"
              >
                + Add Custom Category
              </button>
            )}
          </div>

          {/* Danger Zone */}
          <div className="pt-4 border-t border-border-subtle">
            <h3 className="text-lg font-medium text-error mb-2">⚠️ Danger Zone</h3>
            <p className="text-sm text-text-tertiary mb-4">
              These actions are permanent and cannot be undone.
            </p>

            <div className="border border-error/30 rounded-lg p-4 bg-error-bg/20">
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1">
                  <h4 className="text-sm font-medium text-text-primary mb-1">Clear All Data</h4>
                  <p className="text-xs text-text-secondary">
                    Permanently delete all images and tasks from the database. This will not delete the actual image files from your computer.
                  </p>
                </div>
                <button
                  onClick={handleClearAllData}
                  disabled={clearingData}
                  className="btn-secondary bg-error/10 hover:bg-error/20 text-error border-error/30 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
                >
                  {clearingData ? "Clearing..." : "Clear All Data"}
                </button>
              </div>
            </div>
          </div>

          {/* Current Settings Info */}
          {settings && (
            <div className="text-xs text-text-tertiary pt-4 border-t border-border-subtle">
              <p>Last updated: {new Date(settings.updated_at).toLocaleString()}</p>
            </div>
          )}
        </div>

        {/* Footer - Just Close button */}
        <div className="border-t border-border-subtle px-6 py-4 flex justify-end">
          <button
            onClick={onClose}
            className="btn-secondary"
          >
            Close
          </button>
        </div>
      </div>

      {/* Confirm Dialog */}
      <ConfirmDialog
        isOpen={confirmDialog.isOpen}
        title={confirmDialog.title}
        message={confirmDialog.message}
        confirmText="Delete"
        cancelText="Cancel"
        onConfirm={confirmDialog.onConfirm}
        onCancel={() => setConfirmDialog(prev => ({ ...prev, isOpen: false }))}
        variant={confirmDialog.variant || "default"}
        type="confirm"
      />
    </div>
  );
}
