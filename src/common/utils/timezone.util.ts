import { DateTime } from "luxon";

const IST_TIMEZONE = "Asia/Kolkata";

/**
 * Create UTC Date from IST date string (YYYY-MM-DD) and time string (HH:MM)
 * This works regardless of server location
 */
export function createUTCFromIST(dateStr: string, timeStr: string): Date {
  const [hours, minutes] = timeStr.split(":").map(Number);
  const [year, month, day] = dateStr.split("-").map(Number);

  const istDateTime = DateTime.fromObject(
    {
      year,
      month, // Luxon months are 1-indexed
      day,
      hour: hours,
      minute: minutes,
      second: 0,
      millisecond: 0,
    },
    { zone: IST_TIMEZONE },
  );

  return istDateTime.toUTC().toJSDate();
}

/**
 * Create UTC Date from IST date string (YYYY-MM-DD) at start of day
 * This works regardless of server location
 */
export function createUTCDateFromIST(dateStr: string): Date {
  const [year, month, day] = dateStr.split("-").map(Number);

  const istDateTime = DateTime.fromObject(
    {
      year,
      month,
      day,
      hour: 0,
      minute: 0,
      second: 0,
      millisecond: 0,
    },
    { zone: IST_TIMEZONE },
  );

  return istDateTime.toUTC().toJSDate();
}

/**
 * Convert a Date object that was mistakenly stored as UTC but represents IST,
 * into a correct UTC Date object.
 */
export function convertISTStoredToUTC(istStoredDate: Date): Date {
  const istDateTime = DateTime.fromJSDate(istStoredDate, {
    zone: IST_TIMEZONE,
  });
  return istDateTime.toUTC().toJSDate();
}

/**
 * Get start of day in IST (as UTC Date)
 */
export function startOfDayIST(date: Date | string): Date {
  const dt =
    typeof date === "string"
      ? DateTime.fromISO(date, { zone: IST_TIMEZONE })
      : DateTime.fromJSDate(date, { zone: IST_TIMEZONE });
  return dt.startOf("day").toUTC().toJSDate();
}

/**
 * Get end of day in IST (as UTC Date)
 */
export function endOfDayIST(date: Date | string): Date {
  const dt =
    typeof date === "string"
      ? DateTime.fromISO(date, { zone: IST_TIMEZONE })
      : DateTime.fromJSDate(date, { zone: IST_TIMEZONE });
  return dt.endOf("day").toUTC().toJSDate();
}

/**
 * Format UTC date as IST string for display
 */
export function formatIST(
  utcDate: Date,
  format: string = "yyyy-MM-dd HH:mm:ss",
): string {
  return DateTime.fromJSDate(utcDate).setZone(IST_TIMEZONE).toFormat(format);
}

/**
 * Get current time in IST (as UTC Date)
 */
export function nowIST(): Date {
  return DateTime.now().setZone(IST_TIMEZONE).toUTC().toJSDate();
}

/**
 * Parse date string or Date object and convert to start of day in UTC
 */
export function parseDate(dateInput: string | Date): Date {
  if (dateInput instanceof Date) {
    return dateInput;
  }

  // If it's an ISO string with time
  if (dateInput.includes("T")) {
    return new Date(dateInput);
  }

  // If it's a plain date string (YYYY-MM-DD), treat as IST
  return createUTCDateFromIST(dateInput);
}
