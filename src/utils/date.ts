/**
 * Returns YYYY-MM-DD shifted by the configurable dayBoundaryHour (default 4 AM).
 * Example: at 01:30 AM with dayBoundaryHour=4, the effective day is still yesterday.
 */
export function getEffectiveDate(dayBoundaryHour = 4, now = new Date()): string {
  const shifted = new Date(now.getTime() - dayBoundaryHour * 60 * 60 * 1000);
  const year = shifted.getFullYear();
  const month = String(shifted.getMonth() + 1).padStart(2, '0');
  const day = String(shifted.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addDaysToDateString(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function formatFriendlyDate(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

export function getRecentDateRange(endDateStr: string, daysCount: number): string[] {
  const dates: string[] = [];
  for (let offset = daysCount - 1; offset >= 0; offset -= 1) {
    dates.push(addDaysToDateString(endDateStr, -offset));
  }
  return dates;
}

export function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}
