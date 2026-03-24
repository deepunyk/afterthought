/**
 * Task helper utilities
 * Common functions for working with tasks throughout the application
 */

import { Task, PriorityBadge } from '../types';
import { PRIORITY_LABELS, PRIORITY_CLASSES } from '../constants';
import { parseAppDate } from './dateUtils';

/**
 * Get priority badge configuration for a given priority level
 *
 * @param priority - Priority level (0-3)
 * @returns Badge configuration with text and CSS classes
 *
 * @example
 * const badge = getPriorityBadge(3);
 * // Returns: { text: "High", className: "bg-priority-high/10 text-priority-high" }
 */
export function getPriorityBadge(priority: number): PriorityBadge {
  const badges: Record<number, PriorityBadge> = {
    0: { text: PRIORITY_LABELS[0], className: PRIORITY_CLASSES[0] },
    1: { text: PRIORITY_LABELS[1], className: PRIORITY_CLASSES[1] },
    2: { text: PRIORITY_LABELS[2], className: PRIORITY_CLASSES[2] },
    3: { text: PRIORITY_LABELS[3], className: PRIORITY_CLASSES[3] },
  };
  return badges[priority] || badges[0];
}

/**
 * Check if a date string represents today's date
 *
 * @param dateString - ISO date string or null
 * @returns true if the date is today, false otherwise
 *
 * @example
 * isToday("2025-10-31T10:00:00Z") // true if today is Oct 31, 2025
 */
export function isToday(dateString: string | null): boolean {
  if (!dateString) return false;
  const date = parseAppDate(dateString);
  const today = new Date();
  return date.toDateString() === today.toDateString();
}

/**
 * Check if a task is overdue
 * A task is overdue if it has a due date in the past and is not completed
 *
 * @param task - Task object to check
 * @returns true if the task is overdue, false otherwise
 *
 * @example
 * isOverdue({ due_date: "2025-01-01", status: "pending" }) // true (if today is after Jan 1)
 */
export function isOverdue(task: Task): boolean {
  if (!task.due_date || task.status === "done") return false;
  const dueDate = parseAppDate(task.due_date);
  const now = new Date();
  return dueDate < now;
}

/**
 * Format a reminder time as human-friendly text
 * Shows relative time (e.g., "2h", "Tomorrow") for near-term reminders
 * and absolute dates for distant reminders
 *
 * @param isoString - ISO datetime string
 * @returns Human-friendly reminder text
 *
 * @example
 * formatReminderDisplay("2025-10-31T16:00:00Z")
 * // If current time is 14:00: Returns "2h"
 * // If current time is 14:00 the day before: Returns "Tomorrow"
 */
export function formatReminderDisplay(isoString: string): string {
  const date = parseAppDate(isoString);
  const now = new Date();
  const diffMs = date.getTime() - now.getTime();
  const diffHours = Math.round(diffMs / (1000 * 60 * 60));
  const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));

  // Handle past reminders
  if (diffMs < 0) {
    const absDiffHours = Math.abs(diffHours);
    const absDiffDays = Math.abs(diffDays);

    if (absDiffHours < 1) {
      return "Now";
    } else if (absDiffHours < 24) {
      return `${absDiffHours}h ago`;
    } else if (absDiffDays === 1) {
      return "Yesterday";
    } else if (absDiffDays < 7) {
      return `${absDiffDays}d ago`;
    } else {
      return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    }
  }

  // Handle future reminders
  if (diffHours < 1) {
    return "Soon";
  } else if (diffHours < 24) {
    return `${diffHours}h`;
  } else if (diffDays === 1) {
    return "Tomorrow";
  } else if (diffDays < 7) {
    return `${diffDays}d`;
  } else {
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }
}

/**
 * Sort tasks by various criteria
 *
 * @param tasks - Array of tasks to sort
 * @param sortType - Sort criteria: "created", "priority", "due_date", or "reminder"
 * @returns Sorted copy of the tasks array
 */
export function sortTasks(tasks: Task[], sortType: string): Task[] {
  const sorted = [...tasks];
  switch (sortType) {
    case "priority":
      sorted.sort((a, b) => b.priority - a.priority);
      break;
    case "due_date":
      sorted.sort((a, b) => {
        if (!a.due_date) return 1;
        if (!b.due_date) return -1;
        return parseAppDate(a.due_date).getTime() - parseAppDate(b.due_date).getTime();
      });
      break;
    case "reminder":
      sorted.sort((a, b) => {
        if (!a.reminder_at) return 1;
        if (!b.reminder_at) return -1;
        return parseAppDate(a.reminder_at).getTime() - parseAppDate(b.reminder_at).getTime();
      });
      break;
    case "created":
    default:
      sorted.sort((a, b) => parseAppDate(b.created_at).getTime() - parseAppDate(a.created_at).getTime());
      break;
  }
  return sorted;
}

/**
 * Filter tasks based on filter type
 *
 * @param tasks - Array of tasks to filter
 * @param filterType - Filter criteria: "all", "pending", "done", "today", or "overdue"
 * @returns Filtered copy of the tasks array
 */
export function filterTasks(tasks: Task[], filterType: string): Task[] {
  switch (filterType) {
    case "pending":
      return tasks.filter(t => t.status === "pending");
    case "done":
      return tasks.filter(t => t.status === "done");
    case "today":
      return tasks.filter(t => t.status !== "done" && isToday(t.due_date));
    case "overdue":
      return tasks.filter(t => isOverdue(t));
    case "all":
    default:
      return tasks;
  }
}
