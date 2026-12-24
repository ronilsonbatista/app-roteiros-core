import {
  isNearAnchor,
  readCoord,
  resolveAnchor,
} from './place-anchor.util';

describe('place anchor', () => {
  const rome = { latitude: 41.8902, longitude: 12.4922 };
  const newYork = { latitude: 40.7128, longitude: -74.006 };

  it('reads finite coordinates and rejects the null island', () => {
    expect(readCoord(41.89, 12.49)).toEqual({
      latitude: 41.89,
      longitude: 12.49,
    });
    expect(readCoord(0, 0)).toBeNull();
    expect(readCoord(null, 12)).toBeNull();
  });

  it('keeps the stay as the anchor even when another stop is far away', () => {
    expect(
      resolveAnchor(rome, [newYork, { latitude: 41.9, longitude: 12.5 }]),
    ).toEqual(rome);
  });

  it('ignores a lone far stop when most stops share a city', () => {
    const anchor = resolveAnchor(null, [
      { latitude: 41.89, longitude: 12.49 },
      { latitude: 41.9, longitude: 12.48 },
      newYork,
    ]);
    expect(anchor).not.toBeNull();
    expect(isNearAnchor(anchor, rome)).toBe(true);
    expect(isNearAnchor(newYork, anchor)).toBe(false);
  });
});
