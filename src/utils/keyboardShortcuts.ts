/**
 * Cross-platform keyboard shortcut utilities
 * Detects the operating system and provides appropriate key labels
 */

export type Platform = 'mac' | 'windows' | 'linux';

/**
 * Detect the current platform
 */
export function getPlatform(): Platform {
  if (typeof navigator === 'undefined') {
    return 'windows'; // Default fallback
  }

  const platform = navigator.platform.toLowerCase();
  const userAgent = navigator.userAgent.toLowerCase();

  if (platform.includes('mac') || userAgent.includes('macintosh')) {
    return 'mac';
  } else if (platform.includes('linux') || userAgent.includes('linux')) {
    return 'linux';
  }
  return 'windows';
}

/**
 * Key labels for different platforms
 */
export const KEY_LABELS: Record<Platform, Record<string, string>> = {
  mac: {
    mod: '⌘',
    ctrl: '⌃',
    alt: '⌥',
    shift: '⇧',
    enter: '↵',
    backspace: '⌫',
    delete: '⌦',
    escape: 'esc',
    space: 'space',
    up: '↑',
    down: '↓',
    left: '←',
    right: '→',
  },
  windows: {
    mod: 'Ctrl',
    ctrl: 'Ctrl',
    alt: 'Alt',
    shift: 'Shift',
    enter: 'Enter',
    backspace: 'Backspace',
    delete: 'Del',
    escape: 'Esc',
    space: 'Space',
    up: '↑',
    down: '↓',
    left: '←',
    right: '→',
  },
  linux: {
    mod: 'Ctrl',
    ctrl: 'Ctrl',
    alt: 'Alt',
    shift: 'Shift',
    enter: 'Enter',
    backspace: 'Backspace',
    delete: 'Del',
    escape: 'Esc',
    space: 'Space',
    up: '↑',
    down: '↓',
    left: '←',
    right: '→',
  },
};

/**
 * Get the appropriate key label for the current platform
 */
export function getKeyLabel(key: string, platform?: Platform): string {
  const currentPlatform = platform || getPlatform();
  const normalizedKey = key.toLowerCase();

  return KEY_LABELS[currentPlatform][normalizedKey] || key;
}

/**
 * Format a keyboard shortcut for display
 * @param keys - Array of keys (e.g., ['mod', 'k'] or ['ctrl', 'shift', 's'])
 * @param platform - Optional platform override
 * @returns Array of formatted key labels
 */
export function formatShortcut(keys: string[], platform?: Platform): string[] {
  const currentPlatform = platform || getPlatform();
  return keys.map(key => getKeyLabel(key, currentPlatform));
}

/**
 * Common shortcut definitions used throughout the app
 */
export interface ShortcutDefinition {
  keys: string[];
  description: string;
  category: string;
}

export const SHORTCUTS: ShortcutDefinition[] = [
  // Global shortcuts
  { keys: ['mod', 'k'], description: 'Search images and tasks', category: 'global' },
  { keys: ['n'], description: 'Create new task', category: 'global' },
  { keys: ['?'], description: 'Show keyboard shortcuts', category: 'global' },
  { keys: ['escape'], description: 'Close modal / Cancel', category: 'global' },

  // Task List shortcuts
  { keys: ['up'], description: 'Navigate up', category: 'task-list' },
  { keys: ['down'], description: 'Navigate down', category: 'task-list' },
  { keys: ['j'], description: 'Navigate down (vim)', category: 'task-list' },
  { keys: ['k'], description: 'Navigate up (vim)', category: 'task-list' },
  { keys: ['d'], description: 'Toggle task complete', category: 'task-list' },
  { keys: ['space'], description: 'Toggle task complete', category: 'task-list' },
  { keys: ['enter'], description: 'Open task', category: 'task-list' },
  { keys: ['delete'], description: 'Delete task', category: 'task-list' },
  { keys: ['backspace'], description: 'Delete task', category: 'task-list' },

  // Detail view shortcuts
  { keys: ['left'], description: 'Previous', category: 'detail' },
  { keys: ['right'], description: 'Next', category: 'detail' },
  { keys: ['d'], description: 'Toggle task done', category: 'detail' },
  { keys: ['enter'], description: 'Save changes', category: 'detail' },

  // Form shortcuts
  { keys: ['enter'], description: 'Submit form', category: 'form' },
  { keys: ['escape'], description: 'Close form', category: 'form' },
];

/**
 * Group shortcuts by category
 */
export function getShortcutsByCategory(category: string): ShortcutDefinition[] {
  return SHORTCUTS.filter(s => s.category === category);
}

/**
 * Get unique shortcuts by combining duplicates
 */
export function getUniqueShortcuts(shortcuts: ShortcutDefinition[]): Map<string, ShortcutDefinition> {
  const uniqueMap = new Map<string, ShortcutDefinition>();

  shortcuts.forEach(shortcut => {
    const key = `${shortcut.description}-${shortcut.category}`;
    if (!uniqueMap.has(key)) {
      uniqueMap.set(key, shortcut);
    }
  });

  return uniqueMap;
}
