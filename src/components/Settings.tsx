import { useEffect, useRef, useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { emit } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import ColorPicker from "./ColorPicker";
import ConfirmDialog from "./ConfirmDialog";
import DropdownSelect from "./DropdownSelect";
import type { CustomCategory, Settings as SettingsData } from "../types";
import { formatLocalDateTime } from "../utils/dateUtils";
import { MODEL_DESCRIPTIONS, MODEL_OPTIONS } from "../constants/models";

interface SettingsProps {
  onClose: () => void;
  onReplayOnboarding?: () => void;
}

type SettingsMessage = {
  type: "success" | "error";
  text: string;
};

type SettingsSectionId = "ai" | "capture" | "categories" | "support" | "advanced";

type SectionMeta = {
  id: SettingsSectionId;
  title: string;
  description: string;
  badge?: string;
};

const COLOR_PALETTE = [
  "#6b7280", "#ef4444", "#f97316", "#f59e0b", "#eab308", "#84cc16",
  "#10b981", "#059669", "#14b8a6", "#06b6d4", "#0ea5e9", "#3b82f6",
  "#6366f1", "#8b5cf6", "#a855f7", "#d946ef", "#ec4899", "#f43f5e",
];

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

function cn(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(" ");
}

function SettingsCard({
  title,
  description,
  action,
  children,
  tone = "default",
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
  tone?: "default" | "danger";
}) {
  return (
    <section
      className={cn(
        "rounded-2xl border p-5 lg:p-6",
        tone === "danger"
          ? "border-error/30 bg-error-bg/10"
          : "border-border-subtle bg-bg-secondary/80",
      )}
    >
      <div className="flex flex-col gap-4 border-b border-border-subtle/80 pb-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <h3 className={cn("text-base font-semibold", tone === "danger" ? "text-error" : "text-text-primary")}>
            {title}
          </h3>
          {description && (
            <p className="max-w-2xl text-sm leading-6 text-text-secondary">
              {description}
            </p>
          )}
        </div>
        {action && <div className="flex-shrink-0">{action}</div>}
      </div>
      <div className="pt-4">{children}</div>
    </section>
  );
}

function SettingsRow({
  title,
  description,
  children,
  noBorder = false,
}: {
  title: string;
  description: string;
  children: ReactNode;
  noBorder?: boolean;
}) {
  return (
    <div className={cn("py-4 first:pt-0 last:pb-0", !noBorder && "border-t border-border-subtle/80")}>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="max-w-xl space-y-1">
          <h4 className="text-sm font-medium text-text-primary">{title}</h4>
          <p className="text-sm leading-6 text-text-secondary">{description}</p>
        </div>
        <div className="w-full lg:max-w-xl">{children}</div>
      </div>
    </div>
  );
}

function SectionHeader({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <div className="space-y-2">
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-text-tertiary">
        {eyebrow}
      </p>
      <div className="space-y-1">
        <h2 className="text-2xl font-semibold tracking-tight text-text-primary">{title}</h2>
        <p className="max-w-3xl text-sm leading-6 text-text-secondary">{description}</p>
      </div>
    </div>
  );
}

function Pill({
  children,
  tone = "default",
}: {
  children: ReactNode;
  tone?: "default" | "success" | "warning" | "danger";
}) {
  const toneClasses =
    tone === "success"
      ? "border-success/20 bg-success-bg text-success"
      : tone === "warning"
        ? "border-warning/20 bg-warning-bg text-warning"
        : tone === "danger"
          ? "border-error/20 bg-error-bg text-error"
          : "border-border-subtle bg-bg-tertiary text-text-secondary";

  return (
    <span className={cn("inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-medium", toneClasses)}>
      {children}
    </span>
  );
}

function ShortcutPreview({ shortcut }: { shortcut: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {shortcut.split("+").map((key, index) => (
        <span key={`${shortcut}-${key}-${index}`} className="flex items-center gap-2">
          {index > 0 && <span className="text-xs text-text-tertiary">+</span>}
          <kbd className="rounded-md border border-border-subtle bg-bg-primary px-2 py-1 text-xs font-semibold text-text-primary">
            {key.trim()}
          </kbd>
        </span>
      ))}
    </div>
  );
}

function NavIcon({ id }: { id: SettingsSectionId }) {
  switch (id) {
    case "ai":
      return (
        <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24">
          <path d="M9.75 3.5h4.5" />
          <path d="M10.5 2v3" />
          <path d="M13.5 2v3" />
          <path d="M8 8a4 4 0 0 1 8 0v1.5h1A2.5 2.5 0 0 1 19.5 12v3A2.5 2.5 0 0 1 17 17.5h-1.5V20a1 1 0 0 1-1 1h-5a1 1 0 0 1-1-1v-2.5H7A2.5 2.5 0 0 1 4.5 15v-3A2.5 2.5 0 0 1 7 9.5h1V8Z" />
          <circle cx="9.5" cy="13.5" r=".75" fill="currentColor" stroke="none" />
          <circle cx="14.5" cy="13.5" r=".75" fill="currentColor" stroke="none" />
        </svg>
      );
    case "capture":
      return (
        <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24">
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <path d="M8 2v4M16 2v4M3 9h18" />
        </svg>
      );
    case "categories":
      return (
        <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24">
          <path d="m7 7 4-4 6 6-4 4-6-6Z" />
          <path d="m13 13 4 4" />
          <path d="M5 14.5A2.5 2.5 0 1 0 5 19a2.5 2.5 0 0 0 0-5Z" />
        </svg>
      );
    case "support":
      return (
        <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24">
          <path d="M12 6.25v13" />
          <path d="M12 6.25C10.83 5.48 9.25 5 7.5 5 5.75 5 4.17 5.48 3 6.25v13C4.17 18.48 5.75 18 7.5 18c1.75 0 3.33.48 4.5 1.25" />
          <path d="M12 6.25C13.17 5.48 14.75 5 16.5 5c1.75 0 3.33.48 4.5 1.25v13C19.83 18.48 18.25 18 16.5 18c-1.75 0-3.33.48-4.5 1.25" />
        </svg>
      );
    case "advanced":
      return (
        <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" viewBox="0 0 24 24">
          <path d="M12 9v3" />
          <path d="M12 16h.01" />
          <path d="M10.3 3.86 1.82 18a2 2 0 0 0 1.72 3h16.92a2 2 0 0 0 1.72-3L13.7 3.86a2 2 0 0 0-3.4 0Z" />
        </svg>
      );
  }
}

export default function Settings({ onClose, onReplayOnboarding }: SettingsProps) {
  const [settings, setSettings] = useState<SettingsData | null>(null);
  const [activeSection, setActiveSection] = useState<SettingsSectionId>("ai");
  const [apiKey, setApiKey] = useState("");
  const [selectedModel, setSelectedModel] = useState("gpt-5.4-nano");
  const [showKey, setShowKey] = useState(false);
  const [message, setMessage] = useState<SettingsMessage | null>(null);
  const [validating, setValidating] = useState(false);
  const [userIdentifiers, setUserIdentifiers] = useState("");
  const [savedUserIdentifiers, setSavedUserIdentifiers] = useState("");
  const [savingUserIdentifiers, setSavingUserIdentifiers] = useState(false);

  const [categories, setCategories] = useState<CustomCategory[]>([]);
  const [editingCategory, setEditingCategory] = useState<CustomCategory | null>(null);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [newCategoryPrompt, setNewCategoryPrompt] = useState("");
  const [newCategoryCreatesTasks, setNewCategoryCreatesTasks] = useState(false);
  const [newCategoryColor, setNewCategoryColor] = useState(getRandomColor());
  const [showAddCategory, setShowAddCategory] = useState(false);

  const [clearingData, setClearingData] = useState(false);
  const [watchedFolders, setWatchedFolders] = useState<string[]>([]);
  const [snippingShortcut, setSnippingShortcut] = useState("Ctrl+Alt+S");
  const [editingShortcut, setEditingShortcut] = useState(false);
  const [newShortcut, setNewShortcut] = useState("");
  const [shortcutError, setShortcutError] = useState<string | null>(null);
  const [snippingFolder, setSnippingFolder] = useState<string | null>(null);
  const [updatingLaunchOnLogin, setUpdatingLaunchOnLogin] = useState(false);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const savedApiKey = settings?.openai_api_key || "";
  const hasApiKeyChanges = apiKey !== savedApiKey;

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

  useEffect(() => {
    contentRef.current?.scrollTo({ top: 0 });
  }, [activeSection]);

  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (confirmDialog.isOpen) {
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };

    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [confirmDialog.isOpen, onClose]);

  const loadSettings = async () => {
    try {
      const result = await invoke<SettingsData>("get_settings");
      setSettings(result);
      setApiKey(result.openai_api_key || "");
      setSelectedModel(result.openai_model || "gpt-5.4-nano");

      const normalizedIdentifiers = normalizeUserIdentifiers(result.user_identifiers || "");
      setUserIdentifiers(normalizedIdentifiers);
      setSavedUserIdentifiers(normalizedIdentifiers);

      setSnippingShortcut(result.snipping_shortcut || "Ctrl+Alt+S");
      setSnippingFolder(result.snipping_folder || null);

      try {
        let folders = JSON.parse(result.watched_folders || "[]");

        if (folders.length === 0) {
          const defaultFolder = await invoke<string | null>("get_default_watched_folder");
          if (defaultFolder) {
            folders = [defaultFolder];
            await invoke("update_settings", {
              apiKey: null,
              watchedFolders: JSON.stringify(folders),
            });
          }
        }

        setWatchedFolders(folders);
      } catch (error) {
        console.error("Failed to parse watched folders:", error);
        setWatchedFolders([]);
      }
    } catch (error) {
      console.error("Failed to load settings:", error);
      setMessage({ type: "error", text: "Failed to load settings." });
    }
  };

  const loadCategories = async () => {
    try {
      const result = await invoke<CustomCategory[]>("get_custom_categories");
      setCategories(result);
    } catch (error) {
      console.error("Failed to load categories:", error);
      setMessage({ type: "error", text: "Failed to load categories." });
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
      setMessage({ type: "success", text: `Model updated to ${model}.` });
    } catch (error) {
      console.error("Failed to update model:", error);
      setMessage({ type: "error", text: `Failed to update model: ${error}` });
    }
  };

  const saveApiKey = async () => {
    if (!apiKey.trim()) {
      setMessage({ type: "error", text: "Enter an API key first." });
      return;
    }

    setValidating(true);
    setMessage(null);

    try {
      const isValidFormat = await invoke<boolean>("validate_api_key", { apiKey });
      if (!isValidFormat) {
        setMessage({ type: "error", text: "Invalid API key format. Keys should start with 'sk-'." });
        setValidating(false);
        return;
      }

      const isValid = await invoke<boolean>("test_api_key", { apiKey });
      if (isValid) {
        await invoke("update_settings", {
          apiKey,
          openaiModel: null,
          watchedFolders: null,
        });
        await loadSettings();
        setMessage({ type: "success", text: "API key saved." });
      } else {
        setMessage({ type: "error", text: "OpenAI rejected that API key. Double-check it and try again." });
      }
    } catch (error) {
      setMessage({ type: "error", text: `Validation failed: ${error}` });
    } finally {
      setValidating(false);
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
        if (watchedFolders.includes(selected)) {
          setMessage({ type: "error", text: "That folder is already being watched." });
          return;
        }

        const newFolders = [...watchedFolders, selected];
        setWatchedFolders(newFolders);

        await invoke("update_settings", {
          apiKey: null,
          openaiModel: null,
          watchedFolders: JSON.stringify(newFolders),
        });

        setMessage({ type: "success", text: "Folder added." });
        await emit("watched-folders-updated");
      }
    } catch (error) {
      console.error("Failed to add folder:", error);
      setMessage({ type: "error", text: `Failed to add folder: ${error}` });
    }
  };

  const handleRemoveFolder = async (folderPath: string) => {
    if (watchedFolders.length <= 1) {
      setMessage({ type: "error", text: "At least one folder needs to stay watched." });
      return;
    }

    try {
      const newFolders = watchedFolders.filter((folder) => folder !== folderPath);
      setWatchedFolders(newFolders);

      await invoke("update_settings", {
        apiKey: null,
        openaiModel: null,
        watchedFolders: JSON.stringify(newFolders),
      });

      setMessage({ type: "success", text: "Folder removed." });
      await emit("watched-folders-updated");
    } catch (error) {
      console.error("Failed to remove folder:", error);
      setMessage({ type: "error", text: `Failed to remove folder: ${error}` });
    }
  };

  const startShortcutEdit = () => {
    setEditingShortcut(true);
    setNewShortcut(snippingShortcut);
    setShortcutError(null);
  };

  const handleUpdateShortcut = async () => {
    if (!newShortcut.trim()) {
      setShortcutError("Shortcut cannot be empty.");
      return;
    }

    try {
      await invoke("update_snipping_shortcut", {
        newShortcut: newShortcut.trim(),
      });

      setSnippingShortcut(newShortcut.trim());
      setEditingShortcut(false);
      setShortcutError(null);
      setMessage({ type: "success", text: "Snipping shortcut updated." });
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

        await invoke("update_snipping_folder", {
          newFolder: folderPath,
        });

        setSnippingFolder(folderPath);
        setMessage({ type: "success", text: "Snipping save location updated." });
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
      setMessage({ type: "success", text: "Custom snipping folder cleared. Captures will use the first watched folder." });
    } catch (error) {
      console.error("Failed to clear snipping folder:", error);
      setMessage({ type: "error", text: `Failed to clear snipping folder: ${error}` });
    }
  };

  const handleLaunchOnLoginToggle = async () => {
    if (!settings || updatingLaunchOnLogin) {
      return;
    }

    const nextEnabled = !settings.launch_on_login;
    setUpdatingLaunchOnLogin(true);

    try {
      const actualEnabled = await invoke<boolean>("set_launch_on_login", {
        enabled: nextEnabled,
      });

      setSettings((previous) => (
        previous ? { ...previous, launch_on_login: actualEnabled } : previous
      ));
      setMessage({
        type: "success",
        text: actualEnabled
          ? "Afterthought will launch when you sign in."
          : "Afterthought will no longer launch when you sign in.",
      });
    } catch (error) {
      console.error("Failed to update launch-on-login setting:", error);
      setMessage({ type: "error", text: `Failed to update startup setting: ${error}` });
    } finally {
      setUpdatingLaunchOnLogin(false);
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
      setSettings((previous) => (previous ? { ...previous, user_identifiers: normalizedIdentifiers } : previous));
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

  const resetNewCategoryDraft = () => {
    setNewCategoryName("");
    setNewCategoryPrompt("");
    setNewCategoryCreatesTasks(false);
    setNewCategoryColor(getRandomColor());
    setShowAddCategory(false);
  };

  const beginAddCategory = () => {
    setEditingCategory(null);
    setNewCategoryName("");
    setNewCategoryPrompt("");
    setNewCategoryCreatesTasks(false);
    setNewCategoryColor(getRandomColor());
    setShowAddCategory(true);
  };

  const handleAddCategory = async () => {
    if (!newCategoryName.trim() || !newCategoryPrompt.trim()) {
      setMessage({ type: "error", text: "Category name and prompt are required." });
      return;
    }

    try {
      await invoke("add_custom_category", {
        name: newCategoryName.trim().toLowerCase(),
        prompt: newCategoryPrompt.trim(),
        createsTasks: newCategoryCreatesTasks,
        color: newCategoryColor,
      });

      setMessage({ type: "success", text: "Category added." });
      resetNewCategoryDraft();
      await loadCategories();
      await emit("categories-updated");
    } catch (error) {
      console.error("Failed to add category:", error);
      setMessage({ type: "error", text: `Failed to add category: ${error}` });
    }
  };

  const handleUpdateCategory = async () => {
    if (!editingCategory) {
      return;
    }

    try {
      await invoke("update_custom_category", {
        id: editingCategory.id,
        name: editingCategory.name.trim().toLowerCase(),
        prompt: editingCategory.prompt.trim(),
        createsTasks: editingCategory.creates_tasks,
        color: editingCategory.color,
      });

      setMessage({ type: "success", text: "Category updated." });
      setEditingCategory(null);
      await loadCategories();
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
          setMessage({ type: "success", text: "Category deleted." });
          await loadCategories();
          await emit("categories-updated");
          setConfirmDialog((previous) => ({ ...previous, isOpen: false }));
        } catch (error) {
          console.error("Failed to delete category:", error);
          setMessage({ type: "error", text: `Failed to delete category: ${error}` });
          setConfirmDialog((previous) => ({ ...previous, isOpen: false }));
        }
      },
    });
  };

  const handleClearAllData = async () => {
    setConfirmDialog({
      isOpen: true,
      title: "Clear All Data",
      message: "This permanently deletes all images and tasks from your database.\nThis cannot be undone.\n\nDo you want to continue?",
      variant: "danger",
      onConfirm: () => {
        setConfirmDialog({
          isOpen: true,
          title: "Final Warning",
          message: "This is your final warning. All stored images and tasks in the database will be removed.\n\nClick Delete to continue.",
          variant: "danger",
          onConfirm: async () => {
            setClearingData(true);
            setMessage(null);
            setConfirmDialog((previous) => ({ ...previous, isOpen: false }));

            try {
              await invoke("clear_all_data");
              setMessage({ type: "success", text: "All data has been cleared." });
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

  const userIdentifiersDirty = normalizeUserIdentifiers(userIdentifiers) !== savedUserIdentifiers;
  const savedIdentifiersCount = savedUserIdentifiers ? savedUserIdentifiers.split("\n").length : 0;
  const apiConfigured = Boolean(settings?.openai_api_key);
  const activeModel = MODEL_OPTIONS.find((option) => option.value === selectedModel) || MODEL_OPTIONS[0];

  // Keep section metadata centralized so new settings areas can be added without reshaping the shell.
  const sections: SectionMeta[] = [
    {
      id: "ai",
      title: "AI & Analysis",
      description: "Model, API key, and task generation context.",
    },
    {
      id: "capture",
      title: "Capture & Storage",
      description: "Watched folders, shortcut, and save location.",
    },
    {
      id: "categories",
      title: "Categories",
      description: "Prompt-driven workflow categories and routing.",
      badge: `${categories.length}`,
    },
    {
      id: "support",
      title: "Help",
      description: "Onboarding and operational guidance.",
    },
    {
      id: "advanced",
      title: "Advanced",
      description: "Dangerous operations and reset actions.",
    },
  ];

  const renderAiSection = () => (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="Core setup"
        title="AI & analysis"
        description="Manage the model, API key, and the personal context used when Afterthought turns screenshots into tasks."
      />

      <SettingsCard
        title="OpenAI connection"
        description="Connect your OpenAI account to enable screenshot analysis."
        action={<Pill tone={apiConfigured ? "success" : "warning"}>{apiConfigured ? "Connected" : "Not connected"}</Pill>}
      >
        <SettingsRow
          title="API key"
          description="Afterthought stores your key locally and only calls OpenAI when it processes screenshots."
          noBorder
        >
          <div className="space-y-3">
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type={showKey ? "text" : "password"}
                id="apiKey"
                value={apiKey}
                onChange={(e) => {
                  setApiKey(e.target.value);
                  setMessage(null);
                }}
                placeholder="sk-..."
                className="input flex-1"
              />
              <button
                type="button"
                onClick={() => setShowKey((previous) => !previous)}
                className="btn-secondary whitespace-nowrap"
                aria-label={showKey ? "Hide API key" : "Show API key"}
              >
                {showKey ? "Hide" : "Show"}
              </button>
            </div>
            {hasApiKeyChanges && (
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <button
                  type="button"
                  onClick={saveApiKey}
                  disabled={validating || !apiKey.trim()}
                  className="btn-primary disabled:cursor-not-allowed disabled:opacity-50"
                  title="Save your API key"
                >
                  {validating ? "Saving..." : "Save"}
                </button>
              </div>
            )}
          </div>
        </SettingsRow>
      </SettingsCard>

      <SettingsCard
        title="Model selection"
        description="Choose the default model used for OCR, categorization, summaries, and task extraction."
      >
        <SettingsRow
          title="Default model"
          description="Choose the model Afterthought uses for OCR, categorization, summaries, and task extraction."
          noBorder
        >
          <div className="space-y-3">
            <DropdownSelect
              value={selectedModel}
              onChange={handleModelChange}
              ariaLabel="Default model"
              options={MODEL_OPTIONS.map((option) => ({
                value: option.value,
                label: option.badge ? `${option.label} (${option.badge})` : option.label,
                description: option.helper,
              }))}
              className="w-full"
              menuClassName="w-full"
            />

            <div className="rounded-xl border border-border-subtle bg-bg-primary/70 p-4">
              <p className="text-sm font-medium text-text-primary">{activeModel.label}</p>
              <p className="mt-2 text-sm leading-6 text-text-secondary">
                {MODEL_DESCRIPTIONS[selectedModel]}
              </p>
              <p className="mt-2 text-xs leading-5 text-text-tertiary">
                Estimates vary with screenshot size, extracted text volume, and output length.
              </p>
            </div>
          </div>
        </SettingsRow>
      </SettingsCard>

      <SettingsCard
        title="Task generation context"
        description="Help Afterthought recognize references to you in screenshots."
        action={
          !userIdentifiersDirty && savedIdentifiersCount > 0 ? (
            <Pill>{savedIdentifiersCount} saved</Pill>
          ) : undefined
        }
      >
        <SettingsRow
          title="Your identifiers"
          description="Add your names, emails, handles, or aliases so tasks produced from screenshots point at the right counterpart."
          noBorder
        >
          <div className="space-y-3">
            <textarea
              id="userIdentifiers"
              value={userIdentifiers}
              onChange={(e) => setUserIdentifiers(e.target.value)}
              placeholder={"Deepak\nDeepak Nayak\ndeepak@clearfeed.ai"}
              rows={5}
              className="input min-h-[132px] resize-y"
            />

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1 text-xs leading-5 text-text-tertiary">
                <p>Add one identifier per line, or separate them with commas.</p>
                <p>Optional, but useful for chat screenshots and request threads.</p>
              </div>

              {userIdentifiersDirty ? (
                <div className="flex gap-2">
                  <button type="button" onClick={handleResetUserIdentifiers} className="btn-secondary text-sm">
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveUserIdentifiers}
                    disabled={savingUserIdentifiers}
                    className="btn-primary text-sm disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {savingUserIdentifiers ? "Saving..." : "Save context"}
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </SettingsRow>
      </SettingsCard>
    </div>
  );

  const renderCaptureSection = () => (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="Capture pipeline"
        title="Capture & storage"
        description="Manage where screenshots come from and where captures are saved."
      />

      <SettingsCard
        title="Watched folders"
        description="Choose the folders Afterthought monitors for new images."
        action={
          <button type="button" onClick={handleAddFolder} className="btn-secondary text-sm">
            Add folder
          </button>
        }
      >
        <SettingsRow
          title="Active sources"
          description="Afterthought watches these locations for PNG, JPG, JPEG, BMP, GIF, and WebP files."
          noBorder
        >
          <div className="space-y-3">
            {watchedFolders.length > 0 ? (
              watchedFolders.map((folder) => (
                <div
                  key={folder}
                  className="flex flex-col gap-3 rounded-xl border border-border-subtle bg-bg-primary/70 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-text-primary">Watched folder</p>
                    <p className="mt-1 truncate font-mono text-xs text-text-secondary" title={folder}>
                      {folder}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveFolder(folder)}
                    disabled={watchedFolders.length <= 1}
                    className="btn-secondary text-sm text-error disabled:cursor-not-allowed disabled:opacity-40"
                    title={watchedFolders.length <= 1 ? "At least one folder needs to stay watched" : "Remove folder"}
                  >
                    Remove
                  </button>
                </div>
              ))
            ) : (
              <div className="rounded-xl border border-dashed border-border bg-bg-primary/70 p-5 text-sm text-text-secondary">
                No folders configured. Add a folder to start processing new images.
              </div>
            )}
          </div>
        </SettingsRow>
      </SettingsCard>

      <SettingsCard
        title="Snipping tool"
        description="Configure the built-in capture shortcut and its save location."
      >
        <SettingsRow
          title="Keyboard shortcut"
          description="Use a shortcut that is easy to remember and does not conflict with other desktop actions."
          noBorder
        >
          {!editingShortcut ? (
            <div className="space-y-3 rounded-xl border border-border-subtle bg-bg-primary/70 p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <ShortcutPreview shortcut={snippingShortcut} />
                <button type="button" onClick={startShortcutEdit} className="btn-secondary text-sm">
                  Change
                </button>
              </div>
              <p className="text-xs leading-5 text-text-tertiary">
                Opens the snipping overlay. Drag to select a region, then release to capture. Press Esc to cancel.
              </p>
            </div>
          ) : (
            <div className="space-y-3 rounded-xl border border-accent/30 bg-accent/5 p-4">
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
                  value={newShortcut}
                  onChange={(e) => setNewShortcut(e.target.value)}
                  placeholder="e.g. Ctrl+Alt+S"
                  className="input flex-1"
                />
                <button type="button" onClick={handleUpdateShortcut} className="btn-primary">
                  Save
                </button>
                <button type="button" onClick={handleCancelShortcutEdit} className="btn-secondary">
                  Cancel
                </button>
              </div>
              {shortcutError && <p className="text-xs text-error">{shortcutError}</p>}
              <p className="text-xs leading-5 text-text-tertiary">
                Examples: Ctrl+Alt+S, Ctrl+Shift+X, Win+Shift+A.
              </p>
            </div>
          )}
        </SettingsRow>

        <SettingsRow
          title="Save location"
          description="You can save snipping captures into a custom folder or route them through the first watched folder."
        >
          <div className="space-y-3 rounded-xl border border-border-subtle bg-bg-primary/70 p-4">
            <div className="space-y-1">
              <p className="text-sm font-medium text-text-primary">
                {snippingFolder || "Using first watched folder"}
              </p>
              <p className="text-xs leading-5 text-text-tertiary">
                {snippingFolder
                  ? "Custom save location"
                  : watchedFolders.length > 0
                    ? `Fallback folder: ${watchedFolders[0]}`
                    : "No watched folders configured yet."}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={handleSelectSnippingFolder} className="btn-secondary text-sm">
                {snippingFolder ? "Change folder" : "Set custom folder"}
              </button>
              {snippingFolder && (
                <button
                  type="button"
                  onClick={handleClearSnippingFolder}
                  className="btn-secondary text-sm"
                  title="Use the first watched folder instead"
                >
                  Use watched folder
                </button>
              )}
            </div>
          </div>
        </SettingsRow>

        <SettingsRow
          title="Processing behavior"
          description="Snipping captures follow the same AI pipeline as files detected in watched folders."
        >
          <div className="rounded-xl border border-info/20 bg-info-bg p-4 text-sm leading-6 text-text-secondary">
            Snipping captures are automatically saved, picked up, and processed by AI after capture.
          </div>
        </SettingsRow>
      </SettingsCard>
    </div>
  );

  const renderCategoryForm = (mode: "new" | "edit") => {
    if (mode === "new") {
      return (
        <div className="space-y-3 rounded-xl border border-accent/30 bg-accent/5 p-4">
          <input
            type="text"
            value={newCategoryName}
            onChange={(e) => setNewCategoryName(e.target.value)}
            className="input text-sm"
            placeholder="Category name, for example meetings"
          />
          <textarea
            value={newCategoryPrompt}
            onChange={(e) => setNewCategoryPrompt(e.target.value)}
            className="input min-h-[108px] text-sm"
            placeholder="Describe what this category includes and how the AI should treat it."
          />
          <ColorPicker label="Category color" value={newCategoryColor} onChange={setNewCategoryColor} />
          <label className="flex items-center gap-2 text-sm text-text-secondary">
            <input
              type="checkbox"
              checked={newCategoryCreatesTasks}
              onChange={(e) => setNewCategoryCreatesTasks(e.target.checked)}
              className="h-4 w-4"
            />
            Create tasks for this category
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={handleAddCategory} className="btn-primary text-sm">
              Add category
            </button>
            <button type="button" onClick={resetNewCategoryDraft} className="btn-secondary text-sm">
              Cancel
            </button>
          </div>
        </div>
      );
    }

    if (!editingCategory) {
      return null;
    }

    return (
      <div className="space-y-3 rounded-xl border border-accent/30 bg-accent/5 p-4">
        <input
          type="text"
          value={editingCategory.name}
          onChange={(e) => setEditingCategory({ ...editingCategory, name: e.target.value })}
          className="input text-sm"
          placeholder="Category name"
          autoFocus
        />
        <textarea
          value={editingCategory.prompt}
          onChange={(e) => setEditingCategory({ ...editingCategory, prompt: e.target.value })}
          className="input min-h-[108px] text-sm"
          placeholder="Describe what this category includes..."
        />
        <ColorPicker
          label="Category color"
          value={editingCategory.color}
          onChange={(color) => setEditingCategory({ ...editingCategory, color })}
        />
        <label className="flex items-center gap-2 text-sm text-text-secondary">
          <input
            type="checkbox"
            checked={editingCategory.creates_tasks}
            onChange={(e) => setEditingCategory({ ...editingCategory, creates_tasks: e.target.checked })}
            className="h-4 w-4"
          />
          Create tasks for this category
        </label>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={handleUpdateCategory} className="btn-primary text-sm">
            Save changes
          </button>
          <button type="button" onClick={() => setEditingCategory(null)} className="btn-secondary text-sm">
            Cancel
          </button>
        </div>
      </div>
    );
  };

  const renderCategoriesSection = () => (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="Workflow design"
        title="Categories"
        description="Create categories that help Afterthought organize screenshots and optionally create follow-up tasks."
      />

      <SettingsCard
        title="Workflow categories"
        description="Each category includes a name, a prompt, a color, and an optional task-creation rule."
        action={
          showAddCategory ? (
            <button type="button" onClick={resetNewCategoryDraft} className="btn-secondary text-sm">
              Close draft
            </button>
          ) : (
            <button
              type="button"
              onClick={beginAddCategory}
              className="btn-secondary text-sm"
            >
              Add category
            </button>
          )
        }
      >
        {showAddCategory && renderCategoryForm("new")}

        <div className={cn("space-y-3", showAddCategory && "mt-4")}>
          {categories.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-bg-primary/70 p-5 text-sm leading-6 text-text-secondary">
              No custom categories yet. Add categories to organize screenshots around your workflow and optionally create follow-up tasks automatically.
            </div>
          ) : (
            categories.map((category) => {
              const isEditing = editingCategory?.id === category.id;

              return (
                <div key={category.id} className="rounded-xl border border-border-subtle bg-bg-primary/70 p-4">
                  {isEditing ? (
                    renderCategoryForm("edit")
                  ) : (
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                      <div className="min-w-0 flex-1 space-y-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className="h-3 w-3 rounded-full ring-1 ring-border-subtle"
                            style={{ backgroundColor: category.color }}
                            aria-hidden="true"
                          />
                          <p className="text-sm font-semibold capitalize text-text-primary">{category.name}</p>
                          {category.creates_tasks && <Pill tone="success">Creates tasks</Pill>}
                        </div>
                        <p className="text-sm leading-6 text-text-secondary">{category.prompt}</p>
                      </div>

                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            resetNewCategoryDraft();
                            setEditingCategory(category);
                          }}
                          className="btn-secondary text-sm"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteCategory(category.id)}
                          className="btn-secondary text-sm text-error"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </SettingsCard>
    </div>
  );

  const renderSupportSection = () => (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="Guidance"
        title="Help"
        description="Find product guidance and onboarding here."
      />

      <SettingsCard
        title="How Afterthought works"
        description="A quick overview of how images move through the product."
      >
        <div className="grid gap-3 md:grid-cols-3">
          <div className="rounded-xl border border-border-subtle bg-bg-primary/70 p-4">
            <p className="text-sm font-medium text-text-primary">1. Capture or drop files</p>
            <p className="mt-2 text-sm leading-6 text-text-secondary">
              Images arrive from watched folders or the snipping tool.
            </p>
          </div>
          <div className="rounded-xl border border-border-subtle bg-bg-primary/70 p-4">
            <p className="text-sm font-medium text-text-primary">2. AI processes the image</p>
            <p className="mt-2 text-sm leading-6 text-text-secondary">
              The selected model extracts text, suggests categories, and creates tasks when needed.
            </p>
          </div>
          <div className="rounded-xl border border-border-subtle bg-bg-primary/70 p-4">
            <p className="text-sm font-medium text-text-primary">3. You review the result</p>
            <p className="mt-2 text-sm leading-6 text-text-secondary">
              Everything stays traceable through the vault, categories, and task views.
            </p>
          </div>
        </div>
      </SettingsCard>

      {onReplayOnboarding && (
        <SettingsCard
          title="Replay onboarding"
          description="Useful if you want to revisit the guided tour after changing the app configuration."
        >
          <SettingsRow
            title="Guided tour"
            description="Replay the onboarding flow to revisit the main concepts and setup recommendations."
            noBorder
          >
            <button
              type="button"
              onClick={() => {
                onReplayOnboarding();
                onClose();
              }}
              className="btn-secondary text-sm"
            >
              Replay onboarding
            </button>
          </SettingsRow>
        </SettingsCard>
      )}

      <SettingsCard
        title="Configuration notes"
        description="Reference details about your current configuration."
      >
        <SettingsRow
          title="Last updated"
          description="Timestamp for the most recent settings change stored in the app."
          noBorder
        >
          <Pill>{settings ? formatLocalDateTime(settings.updated_at) : "Loading..."}</Pill>
        </SettingsRow>
      </SettingsCard>
    </div>
  );

  const renderAdvancedSection = () => (
    <div className="space-y-6">
      <SectionHeader
        eyebrow="Rarely used"
        title="Advanced"
        description="Startup and reset controls."
      />

      <SettingsCard
        title="Startup & reset"
        description="Configure auto-start and destructive actions."
      >
        <div className="divide-y divide-border-subtle/80">
          <div className="flex flex-col gap-4 py-4 first:pt-0 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="text-sm font-medium text-text-primary">Launch on login</h4>
                <Pill tone={settings?.launch_on_login ? "success" : "default"}>
                  {updatingLaunchOnLogin
                    ? "Updating..."
                    : settings?.launch_on_login
                      ? "Enabled"
                      : "Disabled"}
                </Pill>
              </div>
              <p className="text-sm leading-6 text-text-secondary">
                Start Afterthought when you sign in.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings?.launch_on_login ?? false}
              aria-label="Launch Afterthought on login"
              onClick={handleLaunchOnLoginToggle}
              disabled={!settings || updatingLaunchOnLogin}
              className={cn(
                "relative inline-flex h-7 w-12 items-center self-start rounded-full border transition-colors sm:self-auto",
                settings?.launch_on_login
                  ? "border-accent bg-accent"
                  : "border-border-emphasis bg-bg-tertiary",
                (!settings || updatingLaunchOnLogin) && "cursor-not-allowed opacity-60",
              )}
            >
              <span
                className={cn(
                  "inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform",
                  settings?.launch_on_login ? "translate-x-6" : "translate-x-1",
                )}
              />
            </button>
          </div>

          <div className="flex flex-col gap-4 py-4 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <h4 className="text-sm font-medium text-text-primary">Clear all data</h4>
              <p className="text-sm leading-6 text-text-secondary">
                Clear all screenshots and tasks from Afterthought.
              </p>
            </div>
            <button
              type="button"
              onClick={handleClearAllData}
              disabled={clearingData}
              className="btn-secondary self-start whitespace-nowrap border-error/30 bg-error/10 text-error hover:bg-error/20 disabled:cursor-not-allowed disabled:opacity-50 sm:self-auto"
            >
              {clearingData ? "Clearing..." : "Clear all data"}
            </button>
          </div>
        </div>
      </SettingsCard>
    </div>
  );

  const renderActiveSection = () => {
    switch (activeSection) {
      case "ai":
        return renderAiSection();
      case "capture":
        return renderCaptureSection();
      case "categories":
        return renderCategoriesSection();
      case "support":
        return renderSupportSection();
      case "advanced":
        return renderAdvancedSection();
      default:
        return null;
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm sm:p-4"
      onClick={onClose}
    >
      <div
        className="flex h-[min(92vh,880px)] w-full max-w-6xl flex-col overflow-hidden rounded-[28px] border border-border-emphasis bg-bg-elevated shadow-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="border-b border-border-subtle px-5 py-4 lg:px-6">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1">
              <h1 className="text-xl font-semibold tracking-tight text-text-primary">Settings</h1>
              <p className="max-w-2xl text-sm leading-6 text-text-secondary">
                Manage AI, capture behavior, categories, and app preferences.
              </p>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="btn-ghost flex h-10 w-10 items-center justify-center rounded-full border border-border-subtle text-lg text-text-secondary hover:text-text-primary"
              aria-label="Close settings"
            >
              ×
            </button>
          </div>
        </div>

        {message && (
          <div className="border-b border-border-subtle px-5 py-3 lg:px-6">
            <div
              className={cn(
                "rounded-xl border px-4 py-3 text-sm",
                message.type === "success"
                  ? "border-success/20 bg-success-bg text-success"
                  : "border-error/20 bg-error-bg text-error",
              )}
            >
              {message.text}
            </div>
          </div>
        )}

        <div className="grid min-h-0 flex-1 overflow-hidden lg:grid-cols-[260px_minmax(0,1fr)]">
          <aside className="min-h-0 overflow-y-auto border-b border-border-subtle bg-bg-secondary/60 p-3 lg:border-b-0 lg:border-r lg:p-5">
            <div className="space-y-4">
              <nav className="flex gap-2 overflow-x-auto pb-1 lg:grid lg:gap-2 lg:overflow-visible lg:pb-0" aria-label="Settings sections">
                {sections.map((section) => {
                  const isActive = section.id === activeSection;
                  return (
                    <button
                      key={section.id}
                      type="button"
                      onClick={() => setActiveSection(section.id)}
                      className={cn(
                        "min-w-[168px] shrink-0 rounded-xl border px-3 py-2 text-left transition-all sm:min-w-[190px] sm:px-4 sm:py-3 lg:min-w-0 lg:rounded-2xl lg:p-4",
                        isActive
                          ? "border-accent bg-accent/10 text-text-primary shadow-card"
                          : "border-border-subtle bg-bg-primary/60 text-text-secondary hover:border-border hover:bg-bg-primary",
                      )}
                      aria-pressed={isActive}
                    >
                      <div className="flex items-center justify-between gap-3 lg:items-start">
                        <div className="min-w-0 space-y-0 lg:space-y-2">
                          <div className="flex items-center gap-2 text-sm font-medium">
                            <span className={cn(isActive ? "text-accent" : "text-text-tertiary")}>
                              <NavIcon id={section.id} />
                            </span>
                            <span className="truncate">{section.title}</span>
                          </div>
                          <p
                            className={cn(
                              "hidden text-xs leading-5 lg:block",
                              isActive ? "text-text-secondary" : "text-text-tertiary",
                            )}
                          >
                            {section.description}
                          </p>
                        </div>
                        {section.badge && (
                          <span
                            className={cn(
                              "rounded-full border px-2 py-1 text-[11px] font-medium",
                              isActive
                                ? "border-accent/30 bg-bg-primary/60 text-text-primary"
                                : "border-border-subtle bg-bg-secondary text-text-tertiary",
                            )}
                          >
                            {section.badge}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </nav>
            </div>
          </aside>

          <div ref={contentRef} className="min-h-0 overflow-y-auto px-5 py-5 pb-8 lg:px-6 lg:py-6 lg:pb-10">
            {renderActiveSection()}
          </div>
        </div>

        <div className="flex flex-col gap-3 border-t border-border-subtle px-5 py-4 sm:flex-row sm:items-center sm:justify-between lg:px-6">
          <p className="text-xs text-text-tertiary">
            {settings ? `Last updated ${formatLocalDateTime(settings.updated_at)}` : "Loading settings..."}
          </p>
          <button type="button" onClick={onClose} className="btn-secondary self-start sm:self-auto">
            Close
          </button>
        </div>
      </div>

      <ConfirmDialog
        isOpen={confirmDialog.isOpen}
        title={confirmDialog.title}
        message={confirmDialog.message}
        confirmText="Delete"
        cancelText="Cancel"
        onConfirm={confirmDialog.onConfirm}
        onCancel={() => setConfirmDialog((previous) => ({ ...previous, isOpen: false }))}
        variant={confirmDialog.variant || "default"}
        type="confirm"
      />
    </div>
  );
}
