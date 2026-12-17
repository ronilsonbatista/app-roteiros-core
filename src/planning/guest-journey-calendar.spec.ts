import {
  alignGeneratedDaysToCalendar,
  buildGuestDayCalendar,
  resolveGuestJourneyDayCount,
} from './guest-journey-calendar';

describe('guest-journey-calendar', () => {
  const multiCityDec = [
    {
      name: 'Paris',
      order: 1,
      arrivalDate: '2026-12-10',
      departureDate: '2026-12-15',
    },
    {
      name: 'Amsterdã',
      order: 2,
      arrivalDate: '2026-12-15',
      departureDate: '2026-12-20',
    },
    {
      name: 'Londres',
      order: 3,
      arrivalDate: '2026-12-20',
      departureDate: '2026-12-25',
    },
  ];

  it('resolveGuestJourneyDayCount uses overall calendar span (no transfer double-count)', () => {
    // Inclusive 10→25/12 = 16 (not 6+6+6=18)
    expect(resolveGuestJourneyDayCount(multiCityDec)).toBe(16);
  });

  it('resolveGuestJourneyDayCount handles single-city inclusive span', () => {
    expect(
      resolveGuestJourneyDayCount([
        {
          name: 'Paris',
          arrivalDate: '2027-06-01',
          departureDate: '2027-06-07',
        },
      ]),
    ).toBe(7);
  });

  it('resolveGuestJourneyDayCount counts Capadócia 23–27 as 5 inclusive days', () => {
    expect(
      resolveGuestJourneyDayCount([
        {
          name: 'Capadócia',
          arrivalDate: '2026-12-23',
          departureDate: '2026-12-27',
        },
      ]),
    ).toBe(5);
    expect(
      buildGuestDayCalendar([
        {
          name: 'Capadócia',
          arrivalDate: '2026-12-23',
          departureDate: '2026-12-27',
        },
      ]).map((slot) => slot.date),
    ).toEqual([
      '2026-12-23',
      '2026-12-24',
      '2026-12-25',
      '2026-12-26',
      '2026-12-27',
    ]);
  });

  it('buildGuestDayCalendar stamps Dec dates and assigns transfer day to arriving city', () => {
    const slots = buildGuestDayCalendar(multiCityDec);
    expect(slots).toHaveLength(16);
    expect(slots[0]).toMatchObject({
      dayNumber: 1,
      date: '2026-12-10',
      destination: 'Paris',
    });
    expect(slots[5]).toMatchObject({
      dayNumber: 6,
      date: '2026-12-15',
      destination: 'Amsterdã',
    });
    expect(slots[10]).toMatchObject({
      dayNumber: 11,
      date: '2026-12-20',
      destination: 'Londres',
    });
    expect(slots[15]).toMatchObject({
      dayNumber: 16,
      date: '2026-12-25',
      destination: 'Londres',
    });
    expect(slots.every((s) => s.date.startsWith('2026-12-'))).toBe(true);
  });

  it('buildGuestDayCalendar keeps non-overlapping city ranges intact', () => {
    const slots = buildGuestDayCalendar([
      {
        name: 'Roma',
        city: 'Roma',
        arrivalDate: '2026-09-01',
        departureDate: '2026-09-02',
      },
      {
        name: 'Florença',
        city: 'Florença',
        arrivalDate: '2026-09-03',
        departureDate: '2026-09-04',
      },
    ]);
    expect(slots.map((s) => s.destination)).toEqual([
      'Roma',
      'Roma',
      'Florença',
      'Florença',
    ]);
    expect(slots.map((s) => s.date)).toEqual([
      '2026-09-01',
      '2026-09-02',
      '2026-09-03',
      '2026-09-04',
    ]);
  });

  it('alignGeneratedDaysToCalendar truncates AI over-generation and rewrites dates', () => {
    const aiDays = Array.from({ length: 18 }, (_, i) => ({
      dayNumber: i + 1,
      date: `2026-10-${String(i + 1).padStart(2, '0')}`,
      destination: 'Wrong',
      title: `AI Dia ${i + 1}`,
      items: [{ title: `A${i + 1}` }],
    }));

    const aligned = alignGeneratedDaysToCalendar(aiDays, multiCityDec);
    expect(aligned).toHaveLength(16);
    expect(aligned[0].date).toBe('2026-12-10');
    expect(aligned[0].destination).toBe('Paris');
    expect(aligned[0].title).toBe('AI Dia 1');
    expect(aligned[15].date).toBe('2026-12-25');
    expect(aligned[15].destination).toBe('Londres');
  });
});
