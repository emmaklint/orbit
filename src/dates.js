// Day names for headings, buttons and toasts.
import { today, addDays, parseDay } from './store.js';

// "Today", "Tomorrow", "Yesterday", else the weekday.
export function dayTitle(day) {
  const t = today();
  if (day === t) return 'Today';
  if (day === addDays(t, 1)) return 'Tomorrow';
  if (day === addDays(t, -1)) return 'Yesterday';
  return parseDay(day).toLocaleDateString('en-GB', { weekday: 'long' });
}

// For sentences: "Moved to tomorrow", "Pick for Friday".
export function dayName(day) {
  const t = today();
  if (day === t) return 'today';
  if (day === addDays(t, 1)) return 'tomorrow';
  if (day === addDays(t, -1)) return 'yesterday';
  const d = parseDay(day);
  const far = Math.abs(d - parseDay(t)) > 6 * 864e5;
  return d.toLocaleDateString('en-GB', far ? { weekday: 'long', day: 'numeric', month: 'short' } : { weekday: 'long' });
}

export const dateLine = (day) => parseDay(day).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
