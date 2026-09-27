type Platform = 'mac' | 'windows' | 'linux';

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

const KEY_LABELS: Record<Platform, Record<string, string>> = {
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

function getKeyLabel(key: string, platform?: Platform): string {
  const currentPlatform = platform || getPlatform();
  const normalizedKey = key.toLowerCase();

  return KEY_LABELS[currentPlatform][normalizedKey] || key;
}

export function formatShortcut(keys: string[], platform?: Platform): string[] {
  const currentPlatform = platform || getPlatform();
  return keys.map(key => getKeyLabel(key, currentPlatform));
}
