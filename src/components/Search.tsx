import { useState, useEffect, useRef } from "react";
import { invoke, convertFileSrc } from "@tauri-apps/api/core";
import { formatLocalDate, formatLocalTime, parseAppDate } from "../utils/dateUtils";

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

interface CustomCategory {
  id: number;
  name: string;
  prompt: string;
  creates_tasks: boolean;
  color: string;
}

interface TaskPreview {
  title: string;
  description: string | null;
  priority: number;
  due_date: string | null;
  status: string;
}

interface SearchResult {
  id: string;
  filename: string;
  file_path: string;
  taken_at: string;
  status: string;
  extracted_text: string | null;
  category: string | null;
  user_notes?: string | null;
  task: TaskPreview | null;
  task_count: number;
}

interface SearchProps {
  onClose: () => void;
  onSelectScreenshot: (screenshot: Screenshot) => void;
}

type FilterType = "all" | "tasks" | "pending";

function Search({ onClose, onSelectScreenshot }: SearchProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [filter, setFilter] = useState<FilterType>(() => {
    const savedFilter = localStorage.getItem("searchFilter");
    return (savedFilter as FilterType) || "all";
  });
  const [selectedCategory, setSelectedCategory] = useState<string | null>(() => {
    return localStorage.getItem("searchCategory") || null;
  });
  const [categories, setCategories] = useState<CustomCategory[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  // Focus input on mount and load categories
  useEffect(() => {
    inputRef.current?.focus();
    loadCategories();
  }, []);

  // Load categories
  const loadCategories = async () => {
    try {
      const result = await invoke<CustomCategory[]>("get_custom_categories");
      setCategories(result);
    } catch (error) {
      console.error("Failed to load categories:", error);
    }
  };

  // Global keyboard handler for ESC
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };

    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => window.removeEventListener("keydown", handleGlobalKeyDown);
  }, [onClose]);

  // Debounced search
  useEffect(() => {
    const timeoutId = setTimeout(() => {
      if (query.trim().length > 0) {
        performSearch();
      } else {
        setResults([]);
      }
    }, 300);

    return () => clearTimeout(timeoutId);
  }, [query]);

  // Reset selection when filter changes and save to localStorage
  useEffect(() => {
    setSelectedIndex(0);
    localStorage.setItem("searchFilter", filter);
  }, [filter]);

  // Save selected category to localStorage
  useEffect(() => {
    setSelectedIndex(0);
    if (selectedCategory) {
      localStorage.setItem("searchCategory", selectedCategory);
    } else {
      localStorage.removeItem("searchCategory");
    }
  }, [selectedCategory]);

  const performSearch = async () => {
    setIsSearching(true);
    try {
      const searchResults = await invoke<SearchResult[]>("search_screenshots", {
        query,
        useSemantic: true, // Always use semantic search
        limit: 20,
      });
      setResults(searchResults);
      setSelectedIndex(0);
    } catch (error) {
      console.error("Search failed:", error);
      setResults([]);
    } finally {
      setIsSearching(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    // Apply filters to results for keyboard navigation
    const filteredResults = results.filter((result) => {
      // Apply type filter
      let passesTypeFilter = true;
      switch (filter) {
        case "tasks":
          passesTypeFilter = result.task !== null;
          break;
        case "pending":
          passesTypeFilter = result.task !== null && result.task.status === "pending";
          break;
        case "all":
        default:
          passesTypeFilter = true;
      }

      // Apply category filter
      const passesCategoryFilter = selectedCategory === null || result.category === selectedCategory;

      return passesTypeFilter && passesCategoryFilter;
    });

    if (e.key === "ArrowDown") {
      e.preventDefault();
      e.stopPropagation(); // Prevent arrow keys from propagating
      setSelectedIndex((prev) => Math.min(prev + 1, filteredResults.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      e.stopPropagation(); // Prevent arrow keys from propagating
      setSelectedIndex((prev) => Math.max(prev - 1, 0));
    } else if (e.key === "Enter" && filteredResults.length > 0) {
      e.preventDefault();
      e.stopPropagation(); // Prevent Enter from propagating to parent components
      onSelectScreenshot(filteredResults[selectedIndex]);
      onClose();
    }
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

  const getPriorityColor = (priority: number) => {
    if (priority >= 3) return "text-error";
    if (priority === 2) return "text-warning";
    if (priority === 1) return "text-info";
    return "text-text-tertiary";
  };

  const getPriorityLabel = (priority: number) => {
    if (priority >= 3) return "High";
    if (priority === 2) return "Med";
    if (priority === 1) return "Low";
    return "";
  };

  const formatDueDate = (dueDate: string | null) => {
    if (!dueDate) return null;

    try {
      const parsedDueDate = parseAppDate(dueDate);
      const now = new Date();
      const diffTime = parsedDueDate.getTime() - now.getTime();
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

      if (diffDays < 0) return { text: "Overdue", color: "text-error" };
      if (diffDays === 0) return { text: "Today", color: "text-warning" };
      if (diffDays === 1) return { text: "Tomorrow", color: "text-warning" };
      if (diffDays <= 7) return { text: `${diffDays}d`, color: "text-info" };

      return {
        text: formatLocalDate(dueDate, { month: 'short', day: 'numeric' }),
        color: "text-text-tertiary"
      };
    } catch {
      return null;
    }
  };

  // Apply filters to results
  const filteredResults = results.filter((result) => {
    // Apply type filter
    let passesTypeFilter = true;
    switch (filter) {
      case "tasks":
        passesTypeFilter = result.task !== null;
        break;
      case "pending":
        passesTypeFilter = result.task !== null && result.task.status === "pending";
        break;
      case "all":
      default:
        passesTypeFilter = true;
    }

    // Apply category filter
    const passesCategoryFilter = selectedCategory === null || result.category === selectedCategory;

    return passesTypeFilter && passesCategoryFilter;
  });

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-start justify-center pt-20 px-4"
      onClick={onClose}
    >
      <div
        className="bg-bg-elevated border border-border-subtle rounded-xl shadow-2xl w-full max-w-3xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Header */}
        <div className="p-4 border-b border-border-subtle">
          <div className="relative">
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Search for anything..."
              className="w-full bg-bg-tertiary text-text-primary placeholder-text-tertiary px-4 py-3 pr-10 rounded-lg border border-border-subtle focus:outline-none focus:ring-2 focus:ring-accent focus:border-transparent"
            />
            {isSearching && (
              <div className="absolute right-3 top-1/2 -translate-y-1/2">
                <div className="animate-spin h-5 w-5 border-2 border-accent border-t-transparent rounded-full"></div>
              </div>
            )}
          </div>

          {/* Type Filter Buttons */}
          <div className="flex items-center gap-2 mt-3">
            <button
              onClick={() => setFilter("all")}
              title="Show everything"
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                filter === "all"
                  ? "bg-accent text-white"
                  : "bg-bg-tertiary text-text-secondary hover:bg-bg-secondary"
              }`}
            >
              All
            </button>
            <button
              onClick={() => setFilter("tasks")}
              title="Images with tasks"
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                filter === "tasks"
                  ? "bg-accent text-white"
                  : "bg-bg-tertiary text-text-secondary hover:bg-bg-secondary"
              }`}
            >
              Tasks
            </button>
            <button
              onClick={() => setFilter("pending")}
              title="Tasks that haven't been completed yet"
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                filter === "pending"
                  ? "bg-accent text-white"
                  : "bg-bg-tertiary text-text-secondary hover:bg-bg-secondary"
              }`}
            >
              Pending
            </button>
          </div>

          {/* Category Filter Buttons */}
          {categories.length > 0 && (
            <div className="flex items-center gap-2 mt-2 overflow-x-auto pb-1">
              <button
                onClick={() => setSelectedCategory(null)}
                title="All categories"
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors flex-shrink-0 ${
                  selectedCategory === null
                    ? "bg-accent text-white"
                    : "bg-bg-tertiary text-text-secondary hover:bg-bg-secondary"
                }`}
              >
                All Categories
              </button>
              {categories.map((category) => (
                <button
                  key={category.id}
                  onClick={() => setSelectedCategory(category.name)}
                  title={`Filter by ${category.name}`}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors flex-shrink-0 capitalize ${
                    selectedCategory === category.name
                      ? "text-white"
                      : "hover:opacity-80"
                  }`}
                  style={{
                    backgroundColor: selectedCategory === category.name
                      ? category.color
                      : `${category.color}40`,
                    color: selectedCategory === category.name
                      ? "white"
                      : category.color,
                  }}
                >
                  {category.name}
                </button>
              ))}
            </div>
          )}

          {/* Search Info */}
          <div className="flex items-center justify-between mt-3">
            <span className="text-xs text-text-tertiary">
              Search works across image text, tasks, notes, and categories
            </span>
            <span className="text-xs text-text-tertiary">
              {filteredResults.length} result{filteredResults.length !== 1 ? "s" : ""}
            </span>
          </div>
        </div>

        {/* Search Results */}
        <div className="max-h-[60vh] overflow-y-auto">
          {filteredResults.length === 0 && results.length > 0 && query.trim().length > 0 && (
            <div className="p-8 text-center text-text-tertiary">
              <p className="text-lg mb-1">No results match this filter</p>
              <p className="text-sm">
                Try selecting a different filter or adjusting your search
              </p>
            </div>
          )}

          {results.length === 0 && query.trim().length > 0 && !isSearching && (
            <div className="p-8 text-center text-text-tertiary">
              <p className="text-lg mb-1">No results found</p>
              <p className="text-sm">
                Try describing what you're looking for differently
              </p>
            </div>
          )}

          {results.length === 0 && query.trim().length === 0 && (
            <div className="p-8 text-center text-text-tertiary">
              <p className="text-lg mb-2">Search your images and tasks</p>
              <p className="text-sm mb-4 text-text-secondary">
                Find anything by describing what you're looking for
              </p>
              <div className="text-xs space-y-1.5 max-w-xs mx-auto">
                <p className="font-medium text-text-secondary mb-2">Examples:</p>
                <p className="text-text-tertiary">"API error on dashboard"</p>
                <p className="text-text-tertiary">"customer complaint about login"</p>
                <p className="text-text-tertiary">"feature request for dark mode"</p>
                <p className="text-text-tertiary">"payment issues"</p>
              </div>
            </div>
          )}

          {filteredResults.map((screenshot, index) => (
            <div
              key={screenshot.id}
              className={`p-4 border-b border-border-subtle cursor-pointer transition-colors ${
                index === selectedIndex
                  ? "bg-accent/10"
                  : "hover:bg-bg-secondary"
              }`}
              onClick={() => {
                onSelectScreenshot(screenshot);
                onClose();
              }}
              onMouseEnter={() => setSelectedIndex(index)}
            >
              <div className="flex gap-4">
                {/* Thumbnail */}
                <div className="flex-shrink-0 w-32 h-20 bg-bg-tertiary rounded overflow-hidden">
                  <img
                    src={convertFileSrc(screenshot.file_path)}
                    alt="Image thumbnail"
                    className="w-full h-full object-cover"
                    onError={(e) => {
                      e.currentTarget.style.display = "none";
                      const fallback = document.createElement("div");
                      fallback.className =
                        "w-full h-full flex items-center justify-center text-text-tertiary text-2xl";
                      fallback.textContent = "📷";
                      e.currentTarget.parentElement?.appendChild(fallback);
                    }}
                  />
                </div>

                {/* Info */}
                <div className="flex-1 min-w-0">
                  {/* Title Row */}
                  <div className="flex items-start justify-between gap-2 mb-1">
                    <div className="flex-1 min-w-0">
                      <span className="text-sm font-medium text-text-primary truncate block">
                        {screenshot.task?.title || screenshot.filename}
                      </span>
                    </div>
                    {screenshot.category && (
                      <span
                        className={`text-xs px-2 py-0.5 rounded capitalize flex-shrink-0 ${getCategoryBadgeColor(
                          screenshot.category
                        )}`}
                      >
                        {screenshot.category}
                      </span>
                    )}
                  </div>

                  {/* Task Details or Screenshot Date */}
                  {screenshot.task ? (
                    <div className="space-y-1">
                      {/* Task Metadata */}
                      <div className="flex items-center gap-2 text-xs">
                        {/* Priority */}
                        {screenshot.task.priority > 0 && (
                          <span className={`font-medium ${getPriorityColor(screenshot.task.priority)}`}>
                            ▲ {getPriorityLabel(screenshot.task.priority)}
                          </span>
                        )}

                        {/* Due Date */}
                        {screenshot.task.due_date && (() => {
                          const dueDateInfo = formatDueDate(screenshot.task.due_date);
                          return dueDateInfo && (
                            <span className={`${dueDateInfo.color}`}>
                              📅 {dueDateInfo.text}
                            </span>
                          );
                        })()}

                        {/* Status */}
                        {screenshot.task.status !== "pending" && (
                          <span className="text-success">
                            ✓ {screenshot.task.status}
                          </span>
                        )}

                        {/* Additional Tasks Count */}
                        {screenshot.task_count > 1 && (
                          <span className="text-text-tertiary">
                            +{screenshot.task_count - 1} more
                          </span>
                        )}
                      </div>

                      {/* Task Description or Extracted Text */}
                      {(screenshot.task.description || screenshot.extracted_text) && (
                        <p className="text-sm text-text-secondary line-clamp-2">
                          {screenshot.task.description || screenshot.extracted_text}
                        </p>
                      )}
                    </div>
                  ) : (
                    <>
                      <p className="text-xs text-text-tertiary mb-2">
                        {formatLocalDate(screenshot.taken_at)} •{" "}
                        {formatLocalTime(screenshot.taken_at)}
                      </p>
                      {screenshot.extracted_text && (
                        <p className="text-sm text-text-secondary line-clamp-2">
                          {screenshot.extracted_text}
                        </p>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Footer */}
        <div className="p-3 bg-bg-secondary border-t border-border-subtle flex items-center justify-between text-xs text-text-tertiary">
          <div className="flex items-center gap-4">
            <span>
              <kbd className="px-2 py-1 bg-bg-tertiary rounded border border-border-subtle">
                ↑
              </kbd>{" "}
              <kbd className="px-2 py-1 bg-bg-tertiary rounded border border-border-subtle">
                ↓
              </kbd>{" "}
              Navigate
            </span>
            <span>
              <kbd className="px-2 py-1 bg-bg-tertiary rounded border border-border-subtle">
                Enter
              </kbd>{" "}
              Select
            </span>
          </div>
          <span>
            <kbd className="px-2 py-1 bg-bg-tertiary rounded border border-border-subtle">
              Esc
            </kbd>{" "}
            Close
          </span>
        </div>
      </div>
    </div>
  );
}

export default Search;
