import { BadRequestException } from '@nestjs/common';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Prisma DateTime rejects calendar dates without a time (`YYYY-MM-DD`).
 * The public DTOs accept `@IsDateString()`, which allows that form.
 * Normalize date-only values to UTC midnight so create/update do not 500.
 */
export function toPrismaDateTime(
  value?: string | null,
): Date | null | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (value === null || value === '') {
    return null;
  }

  const normalized = DATE_ONLY.test(value) ? `${value}T00:00:00.000Z` : value;
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) {
    throw new BadRequestException('Data inválida');
  }
  return parsed;
}
