export type DayWindowBounds = {
  startMinutes: number;
  endMinutes: number;
};

const DEFAULT_WINDOW: DayWindowBounds = {
  startMinutes: 9 * 60,
  endMinutes: 20 * 60,
};

export function parseClockToMinutes(value: unknown): number | null {
  const match = String(value || '').match(/(\d{1,2}):(\d{2})/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null;
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

export function itemStartMinutes(item: { timeLabel?: unknown }): number | null {
  return parseClockToMinutes(item?.timeLabel);
}

export function itemEndMinutes(item: {
  timeLabel?: unknown;
  duration?: unknown;
}): number | null {
  const label = String(item?.timeLabel || '');
  const range = label.match(/(\d{1,2}:\d{2})\s*[-–]\s*(\d{1,2}:\d{2})/);
  if (range) return parseClockToMinutes(range[2]);
  const start = parseClockToMinutes(label);
  const duration = Number(item?.duration);
  if (start == null) return null;
  if (Number.isFinite(duration) && duration > 0) return start + duration;
  return start;
}

export function resolveDayWindow(input?: {
  isFirst?: boolean;
  isLast?: boolean;
  arrivalTime?: string | null;
  departureTime?: string | null;
}): DayWindowBounds {
  let start = DEFAULT_WINDOW.startMinutes;
  let end = DEFAULT_WINDOW.endMinutes;
  const arrival = parseClockToMinutes(input?.arrivalTime);
  const departure = parseClockToMinutes(input?.departureTime);
  if (input?.isFirst && arrival != null && arrival > start) start = arrival;
  if (input?.isLast && departure != null && departure < end) end = departure;
  if (end <= start) return DEFAULT_WINDOW;
  return { startMinutes: start, endMinutes: end };
}

export function dayCoversActivityWindow(
  day: { items?: Array<{ timeLabel?: unknown; duration?: unknown }> },
  bounds: DayWindowBounds = DEFAULT_WINDOW,
): boolean {
  const items = Array.isArray(day?.items) ? day.items : [];
  if (items.length === 0) return false;
  const starts = items
    .map((item) => itemStartMinutes(item))
    .filter((value): value is number => value != null);
  const ends = items
    .map((item) => itemEndMinutes(item))
    .filter((value): value is number => value != null);
  if (starts.length === 0 || ends.length === 0) return false;
  const first = Math.min(...starts);
  const last = Math.max(...ends);
  return first <= bounds.startMinutes + 15 && last >= bounds.endMinutes - 15;
}

export function findIncompleteWindowDays(
  days: Array<{
    dayNumber?: number;
    items?: Array<{ timeLabel?: unknown; duration?: unknown }>;
  }>,
  options?: {
    arrivalTime?: string | null;
    departureTime?: string | null;
  },
): number[] {
  return days
    .map((day, index) => {
      const dayNumber = day.dayNumber || index + 1;
      const bounds = resolveDayWindow({
        isFirst: index === 0,
        isLast: index === days.length - 1,
        arrivalTime: options?.arrivalTime,
        departureTime: options?.departureTime,
      });
      return dayCoversActivityWindow(day, bounds) ? null : dayNumber;
    })
    .filter((value): value is number => value != null);
}
