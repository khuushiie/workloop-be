import { DateTime } from 'luxon';

export interface WeekOffRule {
  weekday: number; // Luxon: 1 = Mon … 7 = Sun
  pattern: 'EVERY' | 'NTH';
  occurrences?: number[]; // 1-based occurrence within the month
}

export interface WeekOffConfig {
  rules: WeekOffRule[];
  label?: string;
  effectiveFrom?: string;
}

/**
 * Default config matching legacy hardcoded behavior: every Sunday + 2nd Saturday.
 */
export const DEFAULT_WEEK_OFF_CONFIG: WeekOffConfig = {
  rules: [
    { weekday: 7, pattern: 'EVERY' },
    { weekday: 6, pattern: 'NTH', occurrences: [2] },
  ],
  label: 'Week off',
};

/**
 * Return the 1-based occurrence number of the given weekday within its month.
 * E.g. day = 11 for a Saturday → 2nd Saturday → returns 2.
 */
function nthOccurrenceInMonth(day: number): number {
  return Math.ceil(day / 7);
}

/**
 * Check whether a given date is a configured week-off.
 *
 * @param date   Luxon DateTime (zone is ignored—caller decides which zone to use before calling).
 * @param config WeekOffConfig from the organization. Falls back to DEFAULT_WEEK_OFF_CONFIG when absent.
 */
export function isWeekOffDate(date: DateTime, config: WeekOffConfig | null | undefined): boolean {
  const effectiveConfig = config?.rules?.length ? config : DEFAULT_WEEK_OFF_CONFIG;
  const weekday = date.weekday; // 1-7
  const day = date.day; // 1-31

  for (const rule of effectiveConfig.rules) {
    if (rule.weekday !== weekday) continue;

    if (rule.pattern === 'EVERY') return true;

    if (rule.pattern === 'NTH' && rule.occurrences?.length) {
      const nth = nthOccurrenceInMonth(day);
      if (rule.occurrences.includes(nth)) return true;
    }
  }

  return false;
}

export interface DateRangeConfig {
  effectiveFrom: Date;
  effectiveTo: Date | null;
  config: WeekOffConfig;
}

/**
 * Resolve which WeekOffConfig applies to a given JS Date from
 * a pre-fetched list of date-ranged configs (sorted ascending by effectiveFrom).
 *
 * Priority:
 *   1. Exact range match — date falls within [effectiveFrom, effectiveTo).
 *   2. Latest-start fallback — if no range match, use the config with the
 *      latest effectiveFrom that is still <= date. This covers gaps left when
 *      a history record's effectiveTo was set but no successor record exists.
 *
 * Returns null only when the date is before every config's effectiveFrom.
 */
export function resolveConfigForDate(
  date: Date,
  rangeConfigs: DateRangeConfig[],
): WeekOffConfig | null {
  let latestApplicable: WeekOffConfig | null = null;

  for (let i = rangeConfigs.length - 1; i >= 0; i--) {
    const rc = rangeConfigs[i];
    if (rc === undefined) continue;
    const afterStart = date >= rc.effectiveFrom;
    if (!afterStart) continue;

    const beforeEnd = !rc.effectiveTo || date < rc.effectiveTo;
    if (beforeEnd) return rc.config;

    if (!latestApplicable) {
      latestApplicable = rc.config;
    }
  }

  return latestApplicable;
}
