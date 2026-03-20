export interface DayBounds {
  startMs: number;
  endMs: number;
}

export function getLocalDateString(timestampMs: number = Date.now()): string {
  const date = new Date(timestampMs);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getDayBounds(dateString: string): DayBounds {
  const [yearRaw, monthRaw, dayRaw] = dateString.split('-').map(Number);
  const year = yearRaw || 1970;
  const month = (monthRaw || 1) - 1;
  const day = dayRaw || 1;

  const start = new Date(year, month, day, 0, 0, 0, 0).getTime();
  const end = new Date(year, month, day + 1, 0, 0, 0, 0).getTime();

  return { startMs: start, endMs: end };
}

export function formatDatePart(timestampMs: number, pattern: 'time' | 'file'): string {
  const date = new Date(timestampMs);
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  if (pattern === 'file') {
    return `${hh}-${mm}-${ss}`;
  }
  return `${hh}:${mm}:${ss}`;
}
