# Utility Functions

This directory contains reusable utility functions organized by domain.

## Files

### `taskHelpers.ts`
Common functions for working with tasks.

**Functions:**
- `getPriorityBadge(priority)` - Get badge config for priority level
- `isToday(dateString)` - Check if date is today
- `isOverdue(task)` - Check if task is overdue
- `formatReminderDisplay(isoString)` - Format reminder as human text
- `sortTasks(tasks, sortType)` - Sort tasks by various criteria
- `filterTasks(tasks, filterType)` - Filter tasks by status/date

**Usage Example:**
```typescript
import { getPriorityBadge, isOverdue, sortTasks } from '../utils/taskHelpers';

// Get priority badge
const badge = getPriorityBadge(task.priority);
<span className={badge.className}>{badge.text}</span>

// Check if overdue
if (isOverdue(task)) {
  // Show warning
}

// Sort tasks
const sorted = sortTasks(tasks, "priority");
```

### `categoryHelpers.ts`
Functions for working with custom categories.

**Functions:**
- `getCategoryByName(categories, name)` - Find category by name
- `getCategoryStyles(category)` - Get inline styles for category badge
- `sortCategoriesAlphabetically(categories)` - Sort categories by name
- `getTaskCreatingCategories(categories)` - Get categories that create tasks
- `shouldCreateTasks(categories, categoryName)` - Check if category creates tasks

**Usage Example:**
```typescript
import { getCategoryByName, getCategoryStyles } from '../utils/categoryHelpers';

const category = getCategoryByName(categories, task.category);
const styles = getCategoryStyles(category);

<span style={styles}>{task.category}</span>
```

### `eventHelpers.ts`
Utilities for managing events and keyboard shortcuts.

**Functions:**
- `setupEventListeners(listeners)` - Setup multiple event listeners with auto-cleanup
- `isTypingInInput(event)` - Check if user is typing in an input
- `stopEvent(event)` - Stop propagation and prevent default

**Usage Example:**
```typescript
import { setupEventListeners, isTypingInInput } from '../utils/eventHelpers';
import { EVENTS } from '../constants';

// In a component
useEffect(() => {
  const cleanup = setupEventListeners({
    [EVENTS.TASK_CREATED]: handleTaskCreated,
    [EVENTS.TASK_UPDATED]: handleTaskUpdated,
  });
  return cleanup; // Auto-cleanup on unmount
}, []);

// Keyboard shortcut
const handleKeyDown = (e: KeyboardEvent) => {
  if (isTypingInInput(e)) return; // Ignore if typing
  if (e.key === 'n') createNewTask();
};
```

### `dateUtils.ts`
Date formatting utilities (existing file).

**Functions:**
- `formatHumanFriendlyDate(isoString)` - Format date as "X minutes/hours/days ago"
- `formatHumanFriendlyDateTime(isoString)` - Format datetime with time

### `linkify.ts`
Text processing utilities (existing file).

**Functions:**
- `linkifyText(text)` - Convert URLs in text to clickable links
- `renderMarkdownWithLinks(text)` - Render markdown with link support

## Usage Guidelines

### 1. Always Import from Utils
❌ **Bad:**
```typescript
// Duplicating utility logic in component
const isToday = (date) => { /* ... */ };
```

✅ **Good:**
```typescript
import { isToday } from '../utils/taskHelpers';
```

### 2. Use Constants
❌ **Bad:**
```typescript
if (priority === 3) { /* ... */ }
```

✅ **Good:**
```typescript
import { PRIORITY_HIGH } from '../constants';
if (priority === PRIORITY_HIGH) { /* ... */ }
```

### 3. Event Listener Cleanup
❌ **Bad:**
```typescript
useEffect(() => {
  listen('task-created', handler);
  // No cleanup!
}, []);
```

✅ **Good:**
```typescript
useEffect(() => {
  const cleanup = setupEventListeners({
    [EVENTS.TASK_CREATED]: handler
  });
  return cleanup;
}, []);
```

## Adding New Utilities

When adding new utility functions:

1. **Choose the right file** based on domain (task, category, event, etc.)
2. **Add JSDoc comments** explaining the function
3. **Include examples** in the JSDoc
4. **Update this README** with the new function
5. **Export from the file** so it can be imported elsewhere

Example template:
```typescript
/**
 * Brief description of what the function does
 *
 * @param paramName - Description of parameter
 * @returns Description of return value
 *
 * @example
 * const result = myFunction("example");
 * console.log(result); // Expected output
 */
export function myFunction(paramName: string): ReturnType {
  // Implementation
}
```

## Testing Utilities

All utility functions should be pure functions (no side effects) and easily testable.

Example test structure:
```typescript
import { describe, it, expect } from 'vitest';
import { isOverdue } from './taskHelpers';

describe('isOverdue', () => {
  it('returns true for past due date', () => {
    const task = {
      due_date: '2020-01-01',
      status: 'pending'
    };
    expect(isOverdue(task)).toBe(true);
  });

  it('returns false for completed task', () => {
    const task = {
      due_date: '2020-01-01',
      status: 'done'
    };
    expect(isOverdue(task)).toBe(false);
  });
});
```

## Migration Checklist

To migrate existing code to use these utilities:

- [ ] Replace inline priority badge logic with `getPriorityBadge()`
- [ ] Replace inline date checks with `isToday()` and `isOverdue()`
- [ ] Replace inline sorting with `sortTasks()` and `filterTasks()`
- [ ] Replace inline category lookups with `getCategoryByName()`
- [ ] Replace manual event listener setup with `setupEventListeners()`
- [ ] Replace magic numbers with constants from `../constants`
- [ ] Replace duplicate type definitions with types from `../types`

## Performance Notes

- All utility functions return new arrays/objects (immutable)
- Use memoization (useMemo) when calling expensive utilities in render
- Event listener setup is async but cleanup is sync

Example with memoization:
```typescript
const sortedTasks = useMemo(
  () => sortTasks(tasks, sortBy),
  [tasks, sortBy]
);
```
