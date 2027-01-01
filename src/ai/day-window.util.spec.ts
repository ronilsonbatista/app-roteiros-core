import {
  dayCoversActivityWindow,
  findIncompleteWindowDays,
} from './day-window.util';

describe('day window 09:00-20:00', () => {
  it('accepts a day that starts at 09:00 and ends at 20:00', () => {
    expect(
      dayCoversActivityWindow({
        items: [
          { timeLabel: '09:00 - 10:30', duration: 90 },
          { timeLabel: '19:00 - 20:00', duration: 60 },
        ],
      }),
    ).toBe(true);
  });

  it('rejects a day that stops in the afternoon', () => {
    expect(
      findIncompleteWindowDays([
        {
          dayNumber: 1,
          items: [{ timeLabel: '09:00 - 11:00', duration: 120 }],
        },
      ]),
    ).toEqual([1]);
  });
});
