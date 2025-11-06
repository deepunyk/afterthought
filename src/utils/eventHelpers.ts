/**
 * Event helper utilities
 * Utilities for managing Tauri event listeners
 */

import { listen, UnlistenFn } from "@tauri-apps/api/event";

/**
 * Setup multiple event listeners and return a cleanup function
 * This pattern helps prevent memory leaks by ensuring all listeners are cleaned up
 *
 * @param listeners - Object mapping event names to handler functions
 * @returns Cleanup function that unlistens all events
 *
 * @example
 * useEffect(() => {
 *   const cleanup = setupEventListeners({
 *     'task-created': handleTaskCreated,
 *     'task-updated': handleTaskUpdated,
 *   });
 *   return cleanup;
 * }, [handleTaskCreated, handleTaskUpdated]);
 */
export async function setupEventListeners(
  listeners: Record<string, (event: any) => void>
): Promise<() => void> {
  const unlisteners: UnlistenFn[] = [];

  for (const [eventName, handler] of Object.entries(listeners)) {
    const unlisten = await listen(eventName, handler);
    unlisteners.push(unlisten);
  }

  // Return cleanup function
  return () => {
    unlisteners.forEach(unlisten => unlisten());
  };
}

/**
 * Check if user is currently typing in an input element
 * Useful for preventing keyboard shortcuts while typing
 *
 * @param event - Keyboard event
 * @returns true if user is typing in an input/textarea/select
 *
 * @example
 * const handleKeyDown = (e: KeyboardEvent) => {
 *   if (isTypingInInput(e)) return;
 *   // Handle keyboard shortcut
 * };
 */
export function isTypingInInput(event: KeyboardEvent): boolean {
  const target = event.target as HTMLElement;
  const isInput = target?.tagName === 'INPUT' &&
    (target as HTMLInputElement)?.type !== 'checkbox' &&
    (target as HTMLInputElement)?.type !== 'radio';
  return isInput ||
    target?.tagName === 'TEXTAREA' ||
    target?.tagName === 'SELECT';
}

/**
 * Prevent event propagation and default behavior
 * Common pattern for modal ESC handlers and form submissions
 *
 * @param event - Event to stop
 *
 * @example
 * if (e.key === 'Escape') {
 *   stopEvent(e);
 *   closeModal();
 * }
 */
export function stopEvent(event: Event): void {
  event.preventDefault();
  event.stopPropagation();
}
