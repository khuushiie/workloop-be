import { DateTime } from 'luxon';
import {
  DateRangeConfig,
  isWeekOffDate,
  resolveConfigForDate,
  WeekOffConfig,
} from './week-off.util';

const ZONE = 'Asia/Kolkata';

function dt(y: number, m: number, d: number) {
  return DateTime.fromObject({ year: y, month: m, day: d }, { zone: ZONE });
}

describe('isWeekOffDate', () => {
  describe('DEFAULT config (every Sunday + 2nd Saturday)', () => {
    it('should mark every Sunday as week-off', () => {
      // 2026-04-05 is a Sunday
      expect(isWeekOffDate(dt(2026, 4, 5), null)).toBe(true);
      expect(isWeekOffDate(dt(2026, 4, 12), null)).toBe(true);
      expect(isWeekOffDate(dt(2026, 4, 19), null)).toBe(true);
      expect(isWeekOffDate(dt(2026, 4, 26), null)).toBe(true);
    });

    it('should mark 2nd Saturday only', () => {
      // April 2026: Saturdays fall on 4, 11, 18, 25
      expect(isWeekOffDate(dt(2026, 4, 4), null)).toBe(false); // 1st Sat
      expect(isWeekOffDate(dt(2026, 4, 11), null)).toBe(true); // 2nd Sat
      expect(isWeekOffDate(dt(2026, 4, 18), null)).toBe(false); // 3rd Sat
      expect(isWeekOffDate(dt(2026, 4, 25), null)).toBe(false); // 4th Sat
    });

    it('should not mark weekdays', () => {
      expect(isWeekOffDate(dt(2026, 4, 6), null)).toBe(false); // Monday
      expect(isWeekOffDate(dt(2026, 4, 8), null)).toBe(false); // Wednesday
    });
  });

  describe('EVERY Saturday config', () => {
    const config: WeekOffConfig = {
      rules: [
        { weekday: 7, pattern: 'EVERY' },
        { weekday: 6, pattern: 'EVERY' },
      ],
    };

    it('should mark all Saturdays', () => {
      expect(isWeekOffDate(dt(2026, 4, 4), config)).toBe(true);
      expect(isWeekOffDate(dt(2026, 4, 11), config)).toBe(true);
      expect(isWeekOffDate(dt(2026, 4, 18), config)).toBe(true);
    });
  });

  describe('NTH with 1st and 2nd Saturday', () => {
    const config: WeekOffConfig = {
      rules: [
        { weekday: 7, pattern: 'EVERY' },
        { weekday: 6, pattern: 'NTH', occurrences: [1, 2] },
      ],
    };

    it('should mark 1st and 2nd Saturday only', () => {
      expect(isWeekOffDate(dt(2026, 4, 4), config)).toBe(true); // 1st Sat
      expect(isWeekOffDate(dt(2026, 4, 11), config)).toBe(true); // 2nd Sat
      expect(isWeekOffDate(dt(2026, 4, 18), config)).toBe(false); // 3rd Sat
    });
  });

  describe('month with 5 Saturdays (May 2026)', () => {
    it('should correctly identify 5th Saturday', () => {
      // May 2026: Saturdays on 2, 9, 16, 23, 30
      const config: WeekOffConfig = {
        rules: [{ weekday: 6, pattern: 'NTH', occurrences: [5] }],
      };
      expect(isWeekOffDate(dt(2026, 5, 30), config)).toBe(true);
      expect(isWeekOffDate(dt(2026, 5, 23), config)).toBe(false);
    });
  });

  describe('empty config falls back to default', () => {
    it('should behave like default when rules array is empty', () => {
      const config: WeekOffConfig = { rules: [] };
      expect(isWeekOffDate(dt(2026, 4, 5), config)).toBe(true); // Sunday
    });
  });
});

describe('resolveConfigForDate', () => {
  const configA: WeekOffConfig = {
    rules: [{ weekday: 7, pattern: 'EVERY' }],
    label: 'Config A',
  };
  const configB: WeekOffConfig = {
    rules: [
      { weekday: 7, pattern: 'NTH', occurrences: [3] },
      { weekday: 2, pattern: 'NTH', occurrences: [4, 5] },
    ],
    label: 'Config B',
  };

  function utcDate(y: number, m: number, d: number): Date {
    return new Date(Date.UTC(y, m - 1, d));
  }

  it('should return exact range match', () => {
    const configs: DateRangeConfig[] = [
      {
        effectiveFrom: utcDate(2026, 4, 1),
        effectiveTo: utcDate(2026, 4, 13),
        config: configA,
      },
      {
        effectiveFrom: utcDate(2026, 4, 13),
        effectiveTo: null,
        config: configB,
      },
    ];
    expect(resolveConfigForDate(utcDate(2026, 4, 5), configs)).toBe(configA);
    expect(resolveConfigForDate(utcDate(2026, 4, 19), configs)).toBe(configB);
    expect(resolveConfigForDate(utcDate(2026, 4, 28), configs)).toBe(configB);
  });

  it('should return null when date is before all configs', () => {
    const configs: DateRangeConfig[] = [
      {
        effectiveFrom: utcDate(2026, 4, 13),
        effectiveTo: null,
        config: configB,
      },
    ];
    expect(resolveConfigForDate(utcDate(2026, 4, 1), configs)).toBeNull();
  });

  it('should fall back to latest applicable config when date falls in a gap', () => {
    const configs: DateRangeConfig[] = [
      {
        effectiveFrom: utcDate(2026, 4, 1),
        effectiveTo: utcDate(2026, 4, 13),
        config: configA,
      },
      {
        effectiveFrom: utcDate(2026, 4, 13),
        effectiveTo: utcDate(2026, 4, 20),
        config: configB,
      },
    ];
    expect(resolveConfigForDate(utcDate(2026, 4, 25), configs)).toBe(configB);
  });

  it('should fall back when single record has effectiveTo set', () => {
    const configs: DateRangeConfig[] = [
      {
        effectiveFrom: utcDate(2026, 4, 13),
        effectiveTo: utcDate(2026, 4, 20),
        config: configB,
      },
    ];
    expect(resolveConfigForDate(utcDate(2026, 4, 28), configs)).toBe(configB);
    expect(resolveConfigForDate(utcDate(2026, 4, 10), configs)).toBeNull();
  });

  it('should prefer exact match over fallback', () => {
    const configC: WeekOffConfig = {
      rules: [{ weekday: 6, pattern: 'EVERY' }],
      label: 'Config C',
    };
    const configs: DateRangeConfig[] = [
      {
        effectiveFrom: utcDate(2026, 4, 1),
        effectiveTo: utcDate(2026, 4, 13),
        config: configA,
      },
      {
        effectiveFrom: utcDate(2026, 4, 13),
        effectiveTo: utcDate(2026, 4, 20),
        config: configB,
      },
      {
        effectiveFrom: utcDate(2026, 4, 20),
        effectiveTo: null,
        config: configC,
      },
    ];
    expect(resolveConfigForDate(utcDate(2026, 4, 15), configs)).toBe(configB);
    expect(resolveConfigForDate(utcDate(2026, 4, 25), configs)).toBe(configC);
  });
});
