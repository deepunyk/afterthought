import { useState, useEffect, useRef } from "react";
import { invoke, convertFileSrc } from "@tauri-apps/api/core";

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

function Search({ onClose, onSelectScreenshot }: SearchProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [useSemantic, setUseSemantic] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  // Focus input on mount
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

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
  }, [query, useSemantic]);

  const performSearch = async () => {
    setIsSearching(true);
    try {
      const searchResults = await invoke<SearchResult[]>("search_screenshots", {
        query,
        useSemantic,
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
    if (e.key === "Escape") {
      onClose();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex((prev) => Math.min(prev + 1, results.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex((prev) => Math.max(prev - 1, 0));
    } else if (e.key === "Enter" && results.length > 0) {
      e.preventDefault();
      onSelectScreenshot(results[selectedIndex]);
      onClose();
    }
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
      const date = new Date(dueDate);
      const now = new Date();
      const diffTime = date.getTime() - now.getTime();
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

      if (diffDays < 0) return { text: "Overdue", color: "text-error" };
      if (diffDays === 0) return { text: "Today", color: "text-warning" };
      if (diffDays === 1) return { text: "Tomorrow", color: "text-warning" };
      if (diffDays <= 7) return { text: `${diffDays}d`, color: "text-info" };

      return {
        text: date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        color: "text-text-tertiary"
      };
    } catch {
      return null;
    }
  };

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
              placeholder="Search screenshots..."
              className="w-full bg-bg-tertiary text-text-primary placeholder-text-tertiary px-4 py-3 pr-10 rounded-lg border border-border-subtle focus:outline-none focus:ring-2 focus:ring-accent focus:border-transparent"
            />
            {isSearching && (
              <div className="absolute right-3 top-1/2 -translate-y-1/2">
                <div className="animate-spin h-5 w-5 border-2 border-accent border-t-transparent rounded-full"></div>
              </div>
            )}
          </div>

          {/* Search Options */}
          <div className="flex items-center justify-between mt-3">
            <div className="flex items-center gap-3">
              <button
                onClick={() => setUseSemantic(true)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-all ${
                  useSemantic
                    ? "bg-accent text-white"
                    : "bg-bg-tertiary text-text-tertiary hover:text-text-secondary"
                }`}
              >
                ✨ Semantic
              </button>
              <button
                onClick={() => setUseSemantic(false)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-all ${
                  !useSemantic
                    ? "bg-accent text-white"
                    : "bg-bg-tertiary text-text-tertiary hover:text-text-secondary"
                }`}
              >
                📝 Text
              </button>
            </div>
            <span className="text-xs text-text-tertiary">
              {results.length} result{results.length !== 1 ? "s" : ""}
            </span>
          </div>
        </div>

        {/* Search Results */}
        <div className="max-h-[60vh] overflow-y-auto">
          {results.length === 0 && query.trim().length > 0 && !isSearching && (
            <div className="p-8 text-center text-text-tertiary">
              <p className="text-lg mb-1">No results found</p>
              <p className="text-sm">
                Try a different search term or switch search modes
              </p>
            </div>
          )}

          {results.length === 0 && query.trim().length === 0 && (
            <div className="p-8 text-center text-text-tertiary">
              <p className="text-lg mb-1">Start typing to search</p>
              <p className="text-sm">
                ✨ Semantic search finds screenshots by meaning
              </p>
              <p className="text-sm">📝 Text search finds exact matches</p>
            </div>
          )}

          {results.map((screenshot, index) => (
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
                    alt="Screenshot thumbnail"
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
                        {new Date(screenshot.taken_at).toLocaleDateString()} •{" "}
                        {new Date(screenshot.taken_at).toLocaleTimeString()}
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
