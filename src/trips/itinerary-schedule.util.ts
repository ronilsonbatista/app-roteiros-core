import { PrismaService } from '../prisma/prisma.service';
import { estimateTransit } from '../ai/transit.util';
import { TransitMode } from '@prisma/client';

export function parseTimeToMinutes(timeStr?: string | null): number | null {
  if (!timeStr) return null;
  const match = timeStr.trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return null;
  const hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);
  if (isNaN(hours) || isNaN(minutes)) return null;
  return hours * 60 + minutes;
}

export function formatMinutesToTime(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(24 * 60 - 1, Math.round(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

const DAY_END_MINUTES = 24 * 60 - 1;

/**
 * A label clamped to 23:59 lost the real clock. Keeping it makes every later
 * recalculation stay at the end of the day.
 */
export function isCollapsedTimeLabel(
  timeLabel?: string | null,
  duration?: number | null,
): boolean {
  if (!timeLabel || !timeLabel.includes('-')) return false;
  const [startRaw, endRaw] = timeLabel.split('-');
  const start = parseTimeToMinutes(startRaw);
  const end = parseTimeToMinutes(endRaw);
  const mins = duration && duration > 0 ? Number(duration) : 0;
  if (start == null || mins <= 0) return false;
  if (start >= DAY_END_MINUTES) return true;
  return end != null && end < start;
}

function fallbackStartForItem(item: {
  period?: string | null;
  category?: string | null;
}): number {
  const period = String(item.period || '')
    .trim()
    .toLowerCase();
  if (period === 'night' || period === 'evening' || period === 'noite') {
    return 19 * 60 + 30;
  }
  if (period === 'afternoon' || period === 'tarde') return 14 * 60;
  if (period === 'lunch' || period === 'almoco' || period === 'almoço') {
    return 12 * 60 + 30;
  }
  const category = String(item.category || '').toUpperCase();
  if (category === 'RESTAURANT' || category === 'BAR') return 19 * 60 + 30;
  if (category === 'CAFE') return 9 * 60;
  return 9 * 60;
}

export async function recalculateDayTransits(
  tripDayId: string,
  prisma: PrismaService,
): Promise<void> {
  const day = await prisma.tripDay.findUnique({
    where: { id: tripDayId },
    include: {
      trip: { include: { accommodation: true } },
      items: { orderBy: { order: 'asc' } },
    },
  });

  if (!day || !day.items.length) return;

  const accommodation = day.trip.accommodation;

  for (let i = 0; i < day.items.length; i++) {
    const current = day.items[i];
    let estimate;

    if (i === 0) {
      if (
        day.dayNumber === 1 &&
        accommodation &&
        accommodation.latitude != null &&
        accommodation.longitude != null &&
        current.latitude != null &&
        current.longitude != null
      ) {
        estimate = estimateTransit(
          accommodation.latitude,
          accommodation.longitude,
          current.latitude,
          current.longitude,
        );
      } else {
        estimate = {
          transitDistanceMeters: null,
          transitDurationMinutes: null,
          transitMode: TransitMode.WALKING,
        };
      }
    } else {
      const prev = day.items[i - 1];
      if (
        prev.latitude != null &&
        prev.longitude != null &&
        current.latitude != null &&
        current.longitude != null
      ) {
        estimate = estimateTransit(
          prev.latitude,
          prev.longitude,
          current.latitude,
          current.longitude,
        );
      } else {
        estimate = {
          transitDistanceMeters: null,
          transitDurationMinutes: null,
          transitMode: TransitMode.WALKING,
        };
      }
    }

    if (
      current.transitDistanceMeters !== estimate.transitDistanceMeters ||
      current.transitDurationMinutes !== estimate.transitDurationMinutes ||
      current.transitMode !== estimate.transitMode
    ) {
      await prisma.itineraryItem.update({
        where: { id: current.id },
        data: {
          transitDistanceMeters: estimate.transitDistanceMeters,
          transitDurationMinutes: estimate.transitDurationMinutes,
          transitMode: estimate.transitMode,
        },
      });
    }
  }
}

export async function recalculateDayTimeLabels(
  tripDayId: string,
  prisma: PrismaService,
): Promise<void> {
  const items = await prisma.itineraryItem.findMany({
    where: { tripDayId },
    orderBy: { order: 'asc' },
  });

  if (!items.length) return;

  let currentMinutes: number | null = null;

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    let startMin: number =
      currentMinutes != null ? currentMinutes : fallbackStartForItem(item);

    if (!isCollapsedTimeLabel(item.timeLabel, item.duration)) {
      if (item.timeLabel && item.timeLabel.includes('-')) {
        const parts = item.timeLabel.split('-');
        const parsed = parseTimeToMinutes(parts[0]);
        if (parsed != null) startMin = parsed;
      } else if (item.timeLabel) {
        const parsed = parseTimeToMinutes(item.timeLabel);
        if (parsed != null) startMin = parsed;
      }
    }

    if (currentMinutes != null && startMin < currentMinutes) {
      startMin = currentMinutes;
    }

    const duration: number =
      item.duration && item.duration > 0 ? Number(item.duration) : 60;
    const endMin: number = startMin + duration;

    const newTimeLabel = `${formatMinutesToTime(startMin)} - ${formatMinutesToTime(endMin)}`;

    if (item.timeLabel !== newTimeLabel) {
      await prisma.itineraryItem.update({
        where: { id: item.id },
        data: { timeLabel: newTimeLabel },
      });
    }

    // Transit gap to next activity (use computed transit minutes or 15min default)
    const transitMin =
      item.transitDurationMinutes && item.transitDurationMinutes > 0
        ? item.transitDurationMinutes
        : 15;
    currentMinutes = endMin + transitMin;
  }
}

/**
 * Keep the day's existing clock slots after a reorder.
 * The item that lands in slot i receives the start that slot already had,
 * and only moves later when the previous stop plus transit overlaps it.
 */
export async function rescheduleDayTimeLabels(
  tripDayId: string,
  prisma: PrismaService,
  slotStarts: Array<number | null>,
  fallbackStart: number,
): Promise<void> {
  const items = await prisma.itineraryItem.findMany({
    where: { tripDayId },
    orderBy: { order: 'asc' },
  });

  if (!items.length) return;

  let previousEnd: number | null = null;

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const slotStart = slotStarts[i];
    let startMin =
      slotStart != null
        ? slotStart
        : previousEnd != null
          ? previousEnd
          : fallbackStart;
    if (previousEnd != null && startMin < previousEnd) {
      startMin = previousEnd;
    }

    const duration: number =
      item.duration && item.duration > 0 ? Number(item.duration) : 60;
    const endMin: number = startMin + duration;
    const newTimeLabel = `${formatMinutesToTime(startMin)} - ${formatMinutesToTime(endMin)}`;

    if (item.timeLabel !== newTimeLabel) {
      await prisma.itineraryItem.update({
        where: { id: item.id },
        data: { timeLabel: newTimeLabel },
      });
    }

    const transitMin =
      item.transitDurationMinutes && item.transitDurationMinutes > 0
        ? item.transitDurationMinutes
        : 15;
    previousEnd = endMin + transitMin;
  }
}

export function dayStartMinutes(preferences: unknown): number {
  if (preferences && typeof preferences === 'object') {
    const hours = (preferences as { activityHours?: { startTime?: string } })
      .activityHours;
    const parsed = parseTimeToMinutes(hours?.startTime);
    if (parsed != null) return parsed;
  }
  return 9 * 60;
}
