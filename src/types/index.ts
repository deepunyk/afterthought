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

export interface AnalysisResult {
  extracted_text: string;
  category: string;
  tasks: TaskItem[];
  summary: string | null;
  title?: string | null;
}

export interface TaskItem {
  title: string;
  description: string | null;
  priority: number;
  reminder_at?: string | null;
}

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
  created_at: string;
}

export interface CustomCategory {
  id: number;
  name: string;
  prompt: string;
  creates_tasks: boolean;
  color: string; // Hex color code
}

export interface Settings {
  openai_api_key: string | null;
  openai_model: string;
  watched_folders: string;
  user_identifiers: string | null;
  launch_on_login: boolean;
  onboarding_completed: boolean;
  snipping_shortcut: string;
  snipping_folder: string | null;
  updated_at: string;
}

export interface NotificationData {
  id: string;
  title: string;
  message: string;
  type: "info" | "success" | "warning" | "error" | "processing";
  category?: string;
  onClick?: () => void;
}

export interface PendingScreenshot {
  id: string;
  filename: string;
  file_path: string;
}

export interface PriorityBadge {
  text: string;
  className: string;
}

export type FilterType = "all" | "pending" | "done" | "today" | "overdue";

export type SortType = "created" | "priority" | "due_date" | "reminder";

export type ViewMode = "normal" | "compact";
