/**
 * Parse app timestamps consistently.
 * SQLite CURRENT_TIMESTAMP values are UTC but come back without a timezone suffix,
 * so normalize those before constructing a Date.
 */
export function parseAppDate(value: string): Date {
  const trimmed = value.trim();

  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return new Date(trimmed);
  }

  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}(\.\d+)?$/.test(trimmed)) {
    return new Date(trimmed.replace(" ", "T") + "Z");
  }

  return new Date(trimmed);
}

export function formatLocalDate(
  value: string,
  options?: Intl.DateTimeFormatOptions,
): string {
  return parseAppDate(value).toLocaleDateString("en-US", options);
}

export function formatLocalTime(
  value: string,
  options?: Intl.DateTimeFormatOptions,
): string {
  return parseAppDate(value).toLocaleTimeString("en-US", options);
}

export function formatLocalDateTime(
  value: string,
  options?: Intl.DateTimeFormatOptions,
): string {
  return parseAppDate(value).toLocaleString("en-US", options);
}

/**
 * Format a date string in a human-friendly way
 * Shows relative time for recent dates and formatted dates for older ones
 */
export function formatHumanFriendlyDate(isoString: string): string {
  const date = parseAppDate(isoString);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMinutes = Math.floor(diffMs / (1000 * 60));
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  // Less than 1 minute ago
  if (diffMinutes < 1) {
    return "Just now";
  }

  // Less than 1 hour ago
  if (diffMinutes < 60) {
    return `${diffMinutes}m ago`;
  }

  // Less than 24 hours ago
  if (diffHours < 24) {
    return `${diffHours}h ago`;
  }

  // Yesterday
  if (diffDays === 1) {
    return "Yesterday";
  }

  // Within past week (2-6 days ago)
  if (diffDays < 7) {
    return `${diffDays}d ago`;
  }

  // Within current year
  if (date.getFullYear() === now.getFullYear()) {
    return date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric'
    });
  }

  // Different year
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  });
}

/**
 * Format a date string with time in a human-friendly way
 * Used for due dates and reminders where time is important
 */
export function formatHumanFriendlyDateTime(isoString: string): string {
  const date = parseAppDate(isoString);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dateOnly = new Date(date.getFullYear(), date.getMonth(), date.getDate());

  const diffMs = dateOnly.getTime() - today.getTime();
  const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));

  const timeStr = date.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true
  });

  // Today
  if (diffDays === 0) {
    return `Today at ${timeStr}`;
  }
  // Tomorrow
  if (diffDays === 1) {
    return `Tomorrow at ${timeStr}`;
  }
  // Yesterday
  if (diffDays === -1) {
    return `Yesterday at ${timeStr}`;
  }
  // Within next 6 days (show day of week)
  if (diffDays > 1 && diffDays <= 6) {
    const dayName = date.toLocaleDateString('en-US', { weekday: 'long' });
    return `${dayName} at ${timeStr}`;
  }
  // Within past week (show day of week)
  if (diffDays < -1 && diffDays >= -6) {
    const dayName = date.toLocaleDateString('en-US', { weekday: 'long' });
    return `Last ${dayName} at ${timeStr}`;
  }
  // Same year (show month and day)
  if (date.getFullYear() === now.getFullYear()) {
    const dateStr = date.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric'
    });
    return `${dateStr} at ${timeStr}`;
  }
  // Different year (show full date)
  const dateStr = date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  });
  return `${dateStr} at ${timeStr}`;
}
