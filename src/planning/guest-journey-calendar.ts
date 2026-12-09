import { countInclusiveCalendarDays } from '../billing/trip-pricing';

export type GuestCalendarDestination = {
  name?: string;
  city?: string;
  arrivalDate?: string;
  departureDate?: string;
  numberOfDays?: number;
  days?: number;
  order?: number;
};

export type GuestDaySlot = {
  dayNumber: number;
  date: string; // YYYY-MM-DD (UTC date parts)
  destination: string;
};

function parseDateOnlyUtc(value?: string): Date | null {
  if (!value || typeof value !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) {
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return null;
    return new Date(
      Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate()),
    );
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return new Date(Date.UTC(year, month - 1, day));
}

function formatDateOnlyUtc(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addUtcDays(date: Date, days: number): Date {
  const next = new Date(date.getTime());
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

function destinationLabel(dest: GuestCalendarDestination): string {
  return String(dest.city || dest.name || 'Destino').trim() || 'Destino';
}

function sortedDestinations(
  destinations: GuestCalendarDestination[] | null | undefined,
): GuestCalendarDestination[] {
  const list = Array.isArray(destinations) ? [...destinations] : [];
  return list.sort((a, b) => {
    const ao = a.order ?? 0;
    const bo = b.order ?? 0;
    if (ao !== bo) return ao - bo;
    const aArr = parseDateOnlyUtc(a.arrivalDate)?.getTime() ?? 0;
    const bArr = parseDateOnlyUtc(b.arrivalDate)?.getTime() ?? 0;
    return aArr - bArr;
  });
}

/**
 * Inclusive calendar length of the journey from first arrival to last departure.
 * Avoids double-counting transfer days when summing per-city inclusive spans
 * (e.g. Paris 1–6 + Amsterdam 6–11 + London 11–16 must be 16, not 18).
 */
export function resolveGuestJourneyDayCount(
  destinations: GuestCalendarDestination[] | null | undefined,
): number {
  const list = sortedDestinations(destinations);
  if (list.length === 0) return 0;

  const arrivals = list
    .map((d) => parseDateOnlyUtc(d.arrivalDate))
    .filter((d): d is Date => !!d);
  const departures = list
    .map((d) => parseDateOnlyUtc(d.departureDate))
    .filter((d): d is Date => !!d);

  if (arrivals.length > 0 && departures.length > 0) {
    const start = arrivals.reduce((min, d) => (d < min ? d : min), arrivals[0]);
    const end = departures.reduce((max, d) => (d > max ? d : max), departures[0]);
    if (end >= start) {
      return countInclusiveCalendarDays(start, end);
    }
  }

  let days = 0;
  for (const d of list) {
    if (d.numberOfDays && Number(d.numberOfDays) > 0) {
      days += Number(d.numberOfDays);
    } else if (d.days && Number(d.days) > 0) {
      days += Number(d.days);
    } else {
      days += 3;
    }
  }
  return Math.max(1, days);
}

/**
 * Build 1-based day slots aligned to the user calendar.
 * Transfer days (shared departure/arrival) belong to the arriving city so
 * city ranges do not overlap and the sum equals resolveGuestJourneyDayCount.
 */
export function buildGuestDayCalendar(
  destinations: GuestCalendarDestination[] | null | undefined,
): GuestDaySlot[] {
  const list = sortedDestinations(destinations);
  const totalDays = resolveGuestJourneyDayCount(list);
  if (totalDays <= 0 || list.length === 0) return [];

  const firstArrival =
    list
      .map((d) => parseDateOnlyUtc(d.arrivalDate))
      .filter((d): d is Date => !!d)
      .sort((a, b) => a.getTime() - b.getTime())[0] ?? null;

  if (!firstArrival) {
    // No calendar dates: allocate dayNumbers/destinations only (keep AI date later).
    const slots: GuestDaySlot[] = [];
    let dayNumber = 1;
    for (let i = 0; i < list.length; i++) {
      const dest = list[i];
      let span = 3;
      if (dest.numberOfDays && Number(dest.numberOfDays) > 0) {
        span = Number(dest.numberOfDays);
      } else if (dest.days && Number(dest.days) > 0) {
        span = Number(dest.days);
      }
      if (i === list.length - 1) {
        span = Math.max(1, totalDays - dayNumber + 1);
      } else {
        span = Math.min(span, Math.max(1, totalDays - dayNumber + 1));
      }
      for (let n = 0; n < span && dayNumber <= totalDays; n++) {
        slots.push({
          dayNumber,
          date: '',
          destination: destinationLabel(dest),
        });
        dayNumber += 1;
      }
    }
    while (dayNumber <= totalDays) {
      slots.push({
        dayNumber,
        date: '',
        destination: destinationLabel(list[list.length - 1]),
      });
      dayNumber += 1;
    }
    return slots;
  }

  // Fill chronologically; a later city overwrites a shared transfer day so
  // Paris 1–6 + Amsterdam 6–11 becomes Paris 1–5 / Amsterdam 6–… without
  // starving a city whose departure is the day before the next arrival.
  const dayToDestination = new Array<string | null>(totalDays).fill(null);

  for (const dest of list) {
    const arrival = parseDateOnlyUtc(dest.arrivalDate) ?? firstArrival;
    const departure =
      parseDateOnlyUtc(dest.departureDate) ??
      addUtcDays(arrival, Math.max(0, (dest.numberOfDays || dest.days || 3) - 1));

    let startOffset = Math.floor(
      (Date.UTC(arrival.getUTCFullYear(), arrival.getUTCMonth(), arrival.getUTCDate()) -
        Date.UTC(
          firstArrival.getUTCFullYear(),
          firstArrival.getUTCMonth(),
          firstArrival.getUTCDate(),
        )) /
        86_400_000,
    );
    let endOffset = Math.floor(
      (Date.UTC(departure.getUTCFullYear(), departure.getUTCMonth(), departure.getUTCDate()) -
        Date.UTC(
          firstArrival.getUTCFullYear(),
          firstArrival.getUTCMonth(),
          firstArrival.getUTCDate(),
        )) /
        86_400_000,
    );

    startOffset = Math.max(0, Math.min(totalDays - 1, startOffset));
    endOffset = Math.max(startOffset, Math.min(totalDays - 1, endOffset));

    const label = destinationLabel(dest);
    for (let offset = startOffset; offset <= endOffset; offset++) {
      dayToDestination[offset] = label;
    }
  }

  let lastLabel = destinationLabel(list[0]);
  for (let offset = 0; offset < totalDays; offset++) {
    if (dayToDestination[offset]) {
      lastLabel = dayToDestination[offset] as string;
    } else {
      dayToDestination[offset] = lastLabel;
    }
  }

  return dayToDestination.map((destination, idx) => ({
    dayNumber: idx + 1,
    date: formatDateOnlyUtc(addUtcDays(firstArrival, idx)),
    destination: (destination as string) || lastLabel,
  }));
}

/**
 * Stamp dayNumber/date/destination from the user calendar onto AI days.
 * Truncates extras when the model returns more days than the calendar.
 */
export function alignGeneratedDaysToCalendar(
  rawDays: any[],
  destinations: GuestCalendarDestination[] | null | undefined,
): any[] {
  const calendar = buildGuestDayCalendar(destinations);
  if (calendar.length === 0) {
    return Array.isArray(rawDays) ? rawDays : [];
  }

  const byNumber = new Map<number, any>();
  for (const day of Array.isArray(rawDays) ? rawDays : []) {
    const n = Number(day?.dayNumber);
    if (Number.isFinite(n) && n > 0) {
      byNumber.set(n, day);
    }
  }

  return calendar.map((slot, idx) => {
    const source =
      byNumber.get(slot.dayNumber) ||
      (Array.isArray(rawDays) ? rawDays[idx] : null) ||
      {};
    return {
      ...source,
      dayNumber: slot.dayNumber,
      date: slot.date || source.date || undefined,
      destination: slot.destination,
      title: source.title || `Dia ${slot.dayNumber}`,
    };
  });
}
