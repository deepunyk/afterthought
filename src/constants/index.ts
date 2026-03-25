/**
 * Application-wide constants
 * Centralized configuration for magic numbers and strings
 */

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
export const PRIORITY_NONE = 0;
export const PRIORITY_LOW = 1;
export const PRIORITY_MEDIUM = 2;
export const PRIORITY_HIGH = 3;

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

// Status values
export const TASK_STATUS_PENDING = "pending" as const;
export const TASK_STATUS_DONE = "done" as const;
export const TASK_STATUS_ARCHIVED = "archived" as const;

export const SCREENSHOT_STATUS_PENDING = "pending_ai" as const;
export const SCREENSHOT_STATUS_PROCESSING = "processing" as const;
export const SCREENSHOT_STATUS_PROCESSED = "processed" as const;
export const SCREENSHOT_STATUS_ERROR = "error" as const;

// Event names
export const EVENTS = {
  SCREENSHOT_DETECTED: "screenshot-detected",
  SCREENSHOT_PROCESSED: "screenshot-processed",
  SCREENSHOT_DELETED: "screenshot-deleted",
  SCREENSHOTS_DELETED: "screenshots-deleted",
  SCREENSHOT_NOTES_UPDATED: "screenshot-notes-updated",
  SCREENSHOT_UPDATED: "screenshot-updated",
  SCREENSHOT_CATEGORY_UPDATED: "screenshot-category-updated",
  SCREENSHOT_DETAIL_OPENED: "screenshot-detail-opened",
  TASK_CREATED: "task-created",
  TASK_UPDATED: "task-updated",
  TASK_DELETED: "task-deleted",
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
export const MAX_FILENAME_DISPLAY_LENGTH = 100;

// Keyboard shortcuts
export const KEYBOARD_SHORTCUTS = {
  SEARCH: "Ctrl+K",
  HELP: "?",
  NEW_TASK: "n",
  NAVIGATE_DOWN: "j",
  NAVIGATE_UP: "k",
  TOGGLE_COMPLETE: "d",
  DELETE: "Delete",
  ESCAPE: "Escape",
  ENTER: "Enter",
} as const;

// Default colors for categories
export const DEFAULT_CATEGORY_COLORS = {
  "bug report": "#ef4444",      // Red
  "feature request": "#8b5cf6", // Purple
  "support ticket": "#f59e0b",  // Amber
  "code review": "#3b82f6",     // Blue
  "meeting notes": "#10b981",   // Green
  "documentation": "#6366f1",   // Indigo
  "reference": "#06b6d4",       // Cyan
  "other": "#6b7280",           // Gray
} as const;

// Error messages
export const ERROR_MESSAGES = {
  FAILED_TO_LOAD_SCREENSHOTS: "Failed to load screenshots",
  FAILED_TO_LOAD_TASKS: "Failed to load tasks",
  FAILED_TO_LOAD_CATEGORIES: "Failed to load categories",
  FAILED_TO_UPDATE_TASK: "Failed to update task",
  FAILED_TO_DELETE_TASK: "Failed to delete task",
  FAILED_TO_SAVE_NOTES: "Failed to save notes",
  API_KEY_NOT_CONFIGURED: "OpenAI API key not configured",
  SCREENSHOT_NOT_FOUND: "Screenshot not found",
} as const;

// Notification settings
export const NOTIFICATION_TYPES = {
  INFO: "info",
  SUCCESS: "success",
  WARNING: "warning",
  ERROR: "error",
} as const;
