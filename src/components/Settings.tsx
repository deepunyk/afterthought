import { useState, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { emit } from "@tauri-apps/api/event";
import ColorPicker from "./ColorPicker";

interface SettingsData {
  id: number;
  openai_api_key: string | null;
  watched_folders: string;
  auto_process: boolean;
  notifications_enabled: boolean;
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

interface SettingsProps {
  onClose: () => void;
}

export default function Settings({ onClose }: SettingsProps) {
  const [settings, setSettings] = useState<SettingsData | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [validating, setValidating] = useState(false);

  // Custom categories state
  const [categories, setCategories] = useState<CustomCategory[]>([]);
  const [editingCategory, setEditingCategory] = useState<CustomCategory | null>(null);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [newCategoryPrompt, setNewCategoryPrompt] = useState("");
  const [newCategoryCreatesTasks, setNewCategoryCreatesTasks] = useState(false);
  const [newCategoryColor, setNewCategoryColor] = useState(getRandomColor());
  const [showAddCategory, setShowAddCategory] = useState(false);

  useEffect(() => {
    loadSettings();
    loadCategories();
  }, []);

  // Handle ESC key press
  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [onClose]);

  const loadSettings = async () => {
    try {
      const result = await invoke<SettingsData>("get_settings");
      setSettings(result);
      if (result.openai_api_key) {
        setApiKey(result.openai_api_key);
      }
    } catch (error) {
      console.error("Failed to load settings:", error);
      setMessage({ type: "error", text: "Failed to load settings" });
    }
  };

  const handleSave = async () => {
    if (!apiKey.trim()) {
      setMessage({ type: "error", text: "API key is required" });
      return;
    }

    setSaving(true);
    setMessage(null);

    try {
      // Validate API key format
      const isValid = await invoke<boolean>("validate_api_key", { apiKey });
      if (!isValid) {
        setMessage({ type: "error", text: "Invalid API key format (should start with 'sk-')" });
        setSaving(false);
        return;
      }

      // Save settings
      await invoke("update_settings", {
        apiKey,
        watchedFolders: null,
      });

      setMessage({ type: "success", text: "Settings saved successfully!" });

      // Reload settings after save
      await loadSettings();
    } catch (error) {
      console.error("Failed to save settings:", error);
      setMessage({ type: "error", text: `Failed to save: ${error}` });
    } finally {
      setSaving(false);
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
      // Make an actual API call to OpenAI to test the key
      const isValid = await invoke<boolean>("test_api_key", { apiKey });
      if (isValid) {
        setMessage({ type: "success", text: "✅ API key is valid! Successfully connected to OpenAI." });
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
    if (!confirm("Delete this category? This action cannot be undone.")) return;

    try {
      await invoke("delete_custom_category", { id });
      setMessage({ type: "success", text: "Category deleted successfully!" });
      await loadCategories();
      // Emit event to notify other components
      await emit("categories-updated");
    } catch (error) {
      console.error("Failed to delete category:", error);
      setMessage({ type: "error", text: `Failed to delete category: ${error}` });
    }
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
                <p className="mt-2 text-xs text-text-tertiary">
                  Get your API key from{" "}
                  <a
                    href="https://platform.openai.com/api-keys"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-accent hover:text-accent-hover underline"
                  >
                    OpenAI Platform
                  </a>
                </p>
              </div>

              <div className="flex gap-2">
                <button
                  onClick={testApiKey}
                  disabled={validating || !apiKey.trim()}
                  className="btn-secondary disabled:opacity-50 disabled:cursor-not-allowed"
                  title="Test your API key by making a real call to OpenAI"
                >
                  {validating ? "Testing with OpenAI..." : "🔑 Test API Key"}
                </button>
              </div>
            </div>
          </div>

          {/* Status Message */}
          {message && (
            <div
              className={`p-4 rounded-lg border ${
                message.type === "success"
                  ? "bg-success-bg border-success/20 text-success"
                  : "bg-error-bg border-error/20 text-error"
              }`}
            >
              {message.text}
            </div>
          )}

          {/* Info Section */}
          <div className="bg-info-bg border border-info/20 rounded-lg p-4">
            <h4 className="text-sm font-medium text-info mb-2">How it works</h4>
            <ul className="text-sm text-text-secondary space-y-1 list-disc list-inside">
              <li>Your API key is stored securely on your device</li>
              <li>We use GPT-4 Vision to analyze screenshots</li>
              <li>Cost: ~$0.01-0.03 per screenshot</li>
              <li>Processing time: 3-10 seconds per screenshot</li>
            </ul>
          </div>

          {/* Custom Categories Section */}
          <div className="pt-4 border-t border-border-subtle">
            <h3 className="text-lg font-medium text-text-primary mb-4">Custom Categories</h3>
            <p className="text-sm text-text-tertiary mb-4">
              Define custom categories with prompts to help AI classify your screenshots. Choose which categories should automatically create tasks.
            </p>

            {/* Categories List */}
            <div className="space-y-2 mb-4">
              {categories.map((category) => (
                <div
                  key={category.id}
                  className="border border-border-subtle rounded-lg p-3 bg-bg-tertiary"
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
                      <label className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={editingCategory.creates_tasks}
                          onChange={(e) =>
                            setEditingCategory({
                              ...editingCategory,
                              creates_tasks: e.target.checked,
                            })
                          }
                          className="w-4 h-4"
                        />
                        <span className="text-text-secondary">Create tasks for this category</span>
                      </label>
                      <div className="flex gap-2">
                        <button onClick={handleUpdateCategory} className="btn-primary text-xs">
                          Save
                        </button>
                        <button
                          onClick={() => setEditingCategory(null)}
                          className="btn-secondary text-xs"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    // View mode
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex-1">
                          <div className="flex items-center gap-2 mb-1">
                            <div
                              className="w-4 h-4 rounded border border-border-subtle flex-shrink-0"
                              style={{ backgroundColor: category.color }}
                              title="Category color"
                            />
                            <span className="font-medium text-text-primary capitalize">
                              {category.name}
                            </span>
                            {category.creates_tasks && (
                              <span className="px-2 py-0.5 text-xs rounded bg-success-bg text-success">
                                Creates Tasks
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-text-secondary">{category.prompt}</p>
                        </div>
                        <div className="flex gap-1">
                          <button
                            onClick={() => setEditingCategory(category)}
                            className="text-xs text-accent hover:underline"
                            title="Edit"
                          >
                            ✏️
                          </button>
                          <button
                            onClick={() => handleDeleteCategory(category.id)}
                            className="text-xs text-error hover:underline"
                            title="Delete"
                          >
                            🗑️
                          </button>
                        </div>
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

          {/* Current Settings Info */}
          {settings && (
            <div className="text-xs text-text-tertiary pt-4 border-t border-border-subtle">
              <p>Last updated: {new Date(settings.updated_at).toLocaleString()}</p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="border-t border-border-subtle px-6 py-4 flex justify-end gap-3">
          <button
            onClick={onClose}
            className="btn-secondary"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={saving || !apiKey.trim()}
            className="btn-primary disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {saving ? "Saving..." : "Save Settings"}
          </button>
        </div>
      </div>
    </div>
  );
}
