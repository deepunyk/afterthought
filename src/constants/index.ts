// Pagination
export const SCREENSHOTS_PER_PAGE = 12;
export const TASKS_PER_PAGE_NORMAL = 5;
export const TASKS_PER_PAGE_COMPACT = 12;

// API and rate limiting
export const DEFAULT_SCREENSHOT_LIMIT = 10000;
export const DEFAULT_TASK_LIMIT = 10000;
export const DEFAULT_OFFSET = 0;

// Timing and delays
export const FOCUS_RELOAD_DELAY_MS = 500;
export const SCREENSHOT_DETECTION_DELAY_MS = 100;
export const TASK_COMPLETE_ANIMATION_DURATION_MS = 800;
export const AUTO_SAVE_FEEDBACK_DURATION_MS = 1000;

// Priority levels
const PRIORITY_NONE = 0;
const PRIORITY_LOW = 1;
const PRIORITY_MEDIUM = 2;
const PRIORITY_HIGH = 3;

export const PRIORITY_LABELS = {
  [PRIORITY_NONE]: "None",
  [PRIORITY_LOW]: "Low",
  [PRIORITY_MEDIUM]: "Med",
  [PRIORITY_HIGH]: "High",
} as const;

export const PRIORITY_CLASSES = {
  [PRIORITY_NONE]: "bg-priority-none/10 text-priority-none",
  [PRIORITY_LOW]: "bg-priority-low/10 text-priority-low",
  [PRIORITY_MEDIUM]: "bg-priority-medium/10 text-priority-medium",
  [PRIORITY_HIGH]: "bg-priority-high/10 text-priority-high",
} as const;

// Event names
export const EVENTS = {
  SCREENSHOT_DETECTED: "screenshot-detected",
  SCREENSHOT_PROCESSED: "screenshot-processed",
  SCREENSHOTS_DELETED: "screenshots-deleted",
  SCREENSHOT_NOTES_UPDATED: "screenshot-notes-updated",
  SCREENSHOT_CATEGORY_UPDATED: "screenshot-category-updated",
  SCREENSHOT_DETAIL_OPENED: "screenshot-detail-opened",
  TASK_CREATED: "task-created",
  TASK_UPDATED: "task-updated",
  TASKS_DELETED: "tasks-deleted",
  CATEGORIES_UPDATED: "categories-updated",
  DATA_CLEARED: "data-cleared",
  REMINDER_DUE: "reminder-due",
  SCREENSHOT_PENDING_REVIEW: "screenshot-pending-review",
  DESKTOP_NOTIFICATION_CLICKED: "desktop-notification-clicked",
} as const;

// Local storage keys
export const STORAGE_KEYS = {
  TASK_VIEW_MODE: "taskViewMode",
  TASK_SORT_BY: "taskSortBy",
} as const;

// UI constraints
export const MAX_TITLE_LENGTH = 40;

export const CATEGORY_COLOR_PALETTE = [
  { name: "Gray", value: "#6b7280" },
  { name: "Red", value: "#ef4444" },
  { name: "Orange", value: "#f97316" },
  { name: "Amber", value: "#f59e0b" },
  { name: "Yellow", value: "#eab308" },
  { name: "Lime", value: "#84cc16" },
  { name: "Green", value: "#10b981" },
  { name: "Emerald", value: "#059669" },
  { name: "Teal", value: "#14b8a6" },
  { name: "Cyan", value: "#06b6d4" },
  { name: "Sky", value: "#0ea5e9" },
  { name: "Blue", value: "#3b82f6" },
  { name: "Indigo", value: "#6366f1" },
  { name: "Violet", value: "#8b5cf6" },
  { name: "Purple", value: "#a855f7" },
  { name: "Fuchsia", value: "#d946ef" },
  { name: "Pink", value: "#ec4899" },
  { name: "Rose", value: "#f43f5e" },
];
