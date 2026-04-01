/**
 * Shared type definitions for the Afterthought application
 * These types are used across multiple components to ensure consistency
 */

/**
 * Represents a screenshot captured and stored in the system
 */
export interface Screenshot {
  id: string;
  filename: string;
  file_path: string;
  taken_at: string;
  status: string; // "pending_ai" | "processing" | "processed" | "error"
  extracted_text: string | null;
  category: string | null;
  user_notes?: string | null;
  title?: string | null;
}

/**
 * Result from AI analysis of a screenshot
 */
export interface AnalysisResult {
  extracted_text: string;
  category: string;
  tasks: TaskItem[];
  summary: string | null;
  title?: string | null;
}

/**
 * Individual task item from AI extraction
 */
export interface TaskItem {
  title: string;
  description: string | null;
  priority: number;
  confidence: number;
  reminder_at?: string | null;
}

/**
 * Represents a task/action item in the system
 */
export interface Task {
  id: string;
  screenshot_id: string | null;
  title: string;
  description: string | null;
  category: string | null;
  due_date: string | null;
  reminder_at: string | null;
  reminder_sent: boolean;
  status: string; // "pending" | "done" | "archived"
  completed_at: string | null;
  priority: number; // 0=none, 1=low, 2=medium, 3=high
  ai_confidence: number | null;
  ai_extracted: boolean;
  created_at: string;
}

/**
 * Custom category definition for screenshot classification
 */
export interface CustomCategory {
  id: number;
  name: string;
  prompt: string;
  creates_tasks: boolean;
  color: string; // Hex color code
  created_at: string;
  updated_at: string;
}

/**
 * Application settings
 */
export interface Settings {
  id: number;
  openai_api_key: string | null;
  openai_model: string;
  watched_folders: string;
  user_identifiers: string | null;
  launch_on_login: boolean;
  auto_process: boolean;
  notifications_enabled: boolean;
  onboarding_completed: boolean;
  snipping_shortcut: string;
  snipping_folder: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * In-app notification data
 */
export interface NotificationData {
  id: string;
  title: string;
  message: string;
  type: "info" | "success" | "warning" | "error" | "processing";
  timestamp: number;
  details?: {
    category?: string;
    tasksCount?: number;
    confidence?: number;
    extractedText?: string;
  };
  taskId?: string;
  onClick?: () => void;
}

/**
 * Confirm dialog state
 */
export interface ConfirmDialogState {
  isOpen: boolean;
  title: string;
  message: string;
  onConfirm: () => void;
}

/**
 * Pending screenshot awaiting user action
 */
export interface PendingScreenshot {
  id: string;
  filename: string;
  file_path: string;
}

/**
 * Task priority badge configuration
 */
export interface PriorityBadge {
  text: string;
  className: string;
}

/**
 * Filter types for task list
 */
export type FilterType = "all" | "pending" | "done" | "today" | "overdue";

/**
 * Sort types for task list
 */
export type SortType = "created" | "priority" | "due_date" | "reminder";

/**
 * View mode for task list display
 */
export type ViewMode = "normal" | "compact";
