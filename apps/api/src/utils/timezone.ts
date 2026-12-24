import type { DatePreset } from '@hisabsetu/validation';
import { BadRequestError } from './errors.js';

export interface ZonedDateParts {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
  hour: number;
  minute: number;
  second: number;
  weekday: number; // 0 (Sun) - 6 (Sat)
}

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

export function validateTimeZone(tz?: string): string {
  const candidate = tz || 'Asia/Kolkata';
  try {
    Intl.DateTimeFormat('en-US', { timeZone: candidate });
    return candidate;
  } catch {
    return 'Asia/Kolkata';
  }
}

export function getZonedDateParts(date: Date, timeZone: string): ZonedDateParts {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    weekday: 'short',
    hour12: false,
  });

  const parts = formatter.formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '0';

  const hourRaw = Number(get('hour'));
  return {
    year: Number(get('year')),
    month: Number(get('month')),
    day: Number(get('day')),
    hour: hourRaw === 24 ? 0 : hourRaw,
    minute: Number(get('minute')),
    second: Number(get('second')),
    weekday: WEEKDAY_MAP[get('weekday')] ?? 0,
  };
}

/**
 * Converts a wall-clock date/time in `timeZone` into an exact UTC Date,
 * accounting for timezone offset & DST transitions.
 */
export function zonedWallTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  ms: number,
  timeZone: string
): Date {
  const utcGuess = Date.UTC(year, month - 1, day, hour, minute, second, ms);
  const guessDate = new Date(utcGuess);
  const zonedAtGuess = getZonedDateParts(guessDate, timeZone);

  const zonedAsUtc = Date.UTC(
    zonedAtGuess.year,
    zonedAtGuess.month - 1,
    zonedAtGuess.day,
    zonedAtGuess.hour,
    zonedAtGuess.minute,
    zonedAtGuess.second,
    ms
  );

  const offsetMs = zonedAsUtc - utcGuess;
  return new Date(utcGuess - offsetMs);
}

export function getPeriodBounds(
  preset: DatePreset,
  timeZone: string,
  now: Date = new Date(),
  customStart?: string,
  customEnd?: string
): { startDate: Date; endDate: Date } {
  const tz = validateTimeZone(timeZone);
  const p = getZonedDateParts(now, tz);

  const dayStart = (y: number, m: number, d: number) => zonedWallTimeToUtc(y, m, d, 0, 0, 0, 0, tz);
  const dayEnd = (y: number, m: number, d: number) =>
    zonedWallTimeToUtc(y, m, d, 23, 59, 59, 999, tz);

  switch (preset) {
    case 'today':
      return { startDate: dayStart(p.year, p.month, p.day), endDate: dayEnd(p.year, p.month, p.day) };

    case 'yesterday': {
      const yest = new Date(Date.UTC(p.year, p.month - 1, p.day - 1));
      return {
        startDate: dayStart(yest.getUTCFullYear(), yest.getUTCMonth() + 1, yest.getUTCDate()),
        endDate: dayEnd(yest.getUTCFullYear(), yest.getUTCMonth() + 1, yest.getUTCDate()),
      };
    }

    case 'this_week': {
      // Monday-start week
      const diffFromMon = (p.weekday + 6) % 7;
      const mon = new Date(Date.UTC(p.year, p.month - 1, p.day - diffFromMon));
      const sun = new Date(Date.UTC(p.year, p.month - 1, p.day - diffFromMon + 6));
      return {
        startDate: dayStart(mon.getUTCFullYear(), mon.getUTCMonth() + 1, mon.getUTCDate()),
        endDate: dayEnd(sun.getUTCFullYear(), sun.getUTCMonth() + 1, sun.getUTCDate()),
      };
    }

    case 'last_week': {
      const diffFromMon = (p.weekday + 6) % 7;
      const mon = new Date(Date.UTC(p.year, p.month - 1, p.day - diffFromMon - 7));
      const sun = new Date(Date.UTC(p.year, p.month - 1, p.day - diffFromMon - 1));
      return {
        startDate: dayStart(mon.getUTCFullYear(), mon.getUTCMonth() + 1, mon.getUTCDate()),
        endDate: dayEnd(sun.getUTCFullYear(), sun.getUTCMonth() + 1, sun.getUTCDate()),
      };
    }

    case 'this_month': {
      const lastDay = new Date(Date.UTC(p.year, p.month, 0)).getUTCDate();
      return { startDate: dayStart(p.year, p.month, 1), endDate: dayEnd(p.year, p.month, lastDay) };
    }

    case 'last_month': {
      const prevMonthDate = new Date(Date.UTC(p.year, p.month - 2, 1));
      const y = prevMonthDate.getUTCFullYear();
      const m = prevMonthDate.getUTCMonth() + 1;
      const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
      return { startDate: dayStart(y, m, 1), endDate: dayEnd(y, m, lastDay) };
    }

    case 'last_3_months': {
      const startMonthDate = new Date(Date.UTC(p.year, p.month - 3, 1));
      const lastDay = new Date(Date.UTC(p.year, p.month, 0)).getUTCDate();
      return {
        startDate: dayStart(startMonthDate.getUTCFullYear(), startMonthDate.getUTCMonth() + 1, 1),
        endDate: dayEnd(p.year, p.month, lastDay),
      };
    }

    case 'this_year':
      return { startDate: dayStart(p.year, 1, 1), endDate: dayEnd(p.year, 12, 31) };

    case 'last_year':
      return { startDate: dayStart(p.year - 1, 1, 1), endDate: dayEnd(p.year - 1, 12, 31) };

    case 'custom': {
      if (!customStart || !customEnd) {
        throw new BadRequestError('startDate and endDate are required for custom range');
      }
      const s = new Date(customStart);
      const e = new Date(customEnd);
      if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) {
        throw new BadRequestError('Invalid custom date range');
      }
      const sp = getZonedDateParts(s, tz);
      const ep = getZonedDateParts(e, tz);
      const startDate =
        customStart.length <= 10
          ? dayStart(
              Number(customStart.slice(0, 4)),
              Number(customStart.slice(5, 7)),
              Number(customStart.slice(8, 10))
            )
          : dayStart(sp.year, sp.month, sp.day);
      const endDate =
        customEnd.length <= 10
          ? dayEnd(
              Number(customEnd.slice(0, 4)),
              Number(customEnd.slice(5, 7)),
              Number(customEnd.slice(8, 10))
            )
          : dayEnd(ep.year, ep.month, ep.day);
      if (startDate.getTime() > endDate.getTime()) {
        throw new BadRequestError('startDate must be before or equal to endDate');
      }
      return { startDate, endDate };
    }
  }
}
