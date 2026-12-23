import { BadRequestException } from '@nestjs/common';
import { toPrismaDateTime } from './prisma-datetime';

describe('toPrismaDateTime', () => {
  it('keeps undefined and null', () => {
    expect(toPrismaDateTime(undefined)).toBeUndefined();
    expect(toPrismaDateTime(null)).toBeNull();
    expect(toPrismaDateTime('')).toBeNull();
  });

  it('accepts date-only values as UTC midnight', () => {
    expect(toPrismaDateTime('2027-08-01')?.toISOString()).toBe(
      '2027-08-01T00:00:00.000Z',
    );
  });

  it('keeps full ISO timestamps', () => {
    expect(toPrismaDateTime('2027-08-01T15:30:00.000Z')?.toISOString()).toBe(
      '2027-08-01T15:30:00.000Z',
    );
  });

  it('rejects invalid dates', () => {
    expect(() => toPrismaDateTime('not-a-date')).toThrow(BadRequestException);
  });
});
