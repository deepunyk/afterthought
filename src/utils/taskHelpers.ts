/** Task date, status, priority, and ordering helpers. */

import type { FilterType, PriorityBadge, SortType, Task } from "../types";
import { PRIORITY_CLASSES, PRIORITY_LABELS } from "../constants";
import { parseAppDate } from "./dateUtils";

const PRIORITY_BADGES: Record<number, PriorityBadge> = {
  0: { text: PRIORITY_LABELS[0], className: PRIORITY_CLASSES[0] },
  1: { text: PRIORITY_LABELS[1], className: PRIORITY_CLASSES[1] },
  2: { text: PRIORITY_LABELS[2], className: PRIORITY_CLASSES[2] },
  3: { text: PRIORITY_LABELS[3], className: PRIORITY_CLASSES[3] },
};

/** Return the label and styling for a task priority. */
export function getPriorityBadge(priority: number): PriorityBadge {
  return PRIORITY_BADGES[priority] ?? PRIORITY_BADGES[0];
}

/** Check whether a date falls on the current local day. */
export function isToday(dateString: string | null): boolean {
  if (!dateString) return false;
  const date = parseAppDate(dateString);
  const today = new Date();
  return date.toDateString() === today.toDateString();
}

/** A task is overdue when its due date has passed and it is not done. */
export function isOverdue(task: Task): boolean {
  if (!task.due_date || task.status === "done") return false;
  const dueDate = parseAppDate(task.due_date);
  const now = new Date();
  return dueDate < now;
}

/** Format reminders as relative time for the next week and dates otherwise. */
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

/** Return a sorted copy of tasks. */
export function sortTasks(tasks: Task[], sortType: SortType): Task[] {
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

/** Return tasks matching a task-list filter. */
export function filterTasks(tasks: Task[], filterType: FilterType): Task[] {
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
