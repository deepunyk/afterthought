import { listen, type Event as TauriEvent, type UnlistenFn } from "@tauri-apps/api/event";

/** Listen to several Tauri events and return a combined cleanup function. */
export async function setupEventListeners(
  listeners: Record<string, (event: TauriEvent<unknown>) => void>
): Promise<() => void> {
  const unlisteners: UnlistenFn[] = [];

  for (const [eventName, handler] of Object.entries(listeners)) {
    const unlisten = await listen(eventName, handler);
    unlisteners.push(unlisten);
  }

  return () => {
    unlisteners.forEach(unlisten => unlisten());
  };
}

/** True when focus is in a text field, textarea, or select. */
export function isTypingInInput(event: KeyboardEvent): boolean {
  const target = event.target as HTMLElement;
  const isInput = target?.tagName === 'INPUT' &&
    (target as HTMLInputElement)?.type !== 'checkbox' &&
    (target as HTMLInputElement)?.type !== 'radio';
  return isInput ||
    target?.tagName === 'TEXTAREA' ||
    target?.tagName === 'SELECT';
}

/** Prevent the default action and stop propagation. */
export function stopEvent(event: Event): void {
  event.preventDefault();
  event.stopPropagation();
}
