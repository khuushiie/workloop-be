import { Transform } from 'class-transformer';

/**
 * Transform decorator that converts string/number to Date object
 * Use this on DTO fields that should be stored as Date in MongoDB
 *
 * @example
 * ```typescript
 * export class CreateEventDto {
 *   @IsDate()
 *   @ToDate()
 *   eventDate: Date;
 * }
 * ```
 */
export function ToDate(): PropertyDecorator {
  return Transform(({ value }): Date | unknown => {
    // Return undefined/null as-is
    if (value === null || value === undefined) {
      return value;
    }

    // Already a Date, return as-is
    if (value instanceof Date) {
      return value;
    }

    // String or number, convert to Date
    if (typeof value === 'string' || typeof value === 'number') {
      const date = new Date(value);
      // Check if valid date
      if (!isNaN(date.getTime())) {
        return date;
      }
    }

    // Invalid value, return as-is (let validator handle it)
    return value;
  });
}

/**
 * Transform decorator for optional Date fields
 * Converts empty strings to undefined, then applies Date transformation
 *
 * @example
 * ```typescript
 * export class UpdateEventDto {
 *   @IsOptional()
 *   @IsDate()
 *   @ToOptionalDate()
 *   eventDate?: Date;
 * }
 * ```
 */
export function ToOptionalDate(): PropertyDecorator {
  return Transform(({ value }): Date | undefined | unknown => {
    // Convert empty string to undefined
    if (value === '' || value === null || value === undefined) {
      return undefined;
    }

    // Already a Date, return as-is
    if (value instanceof Date) {
      return value;
    }

    // String or number, convert to Date
    if (typeof value === 'string' || typeof value === 'number') {
      const date = new Date(value);
      if (!isNaN(date.getTime())) {
        return date;
      }
    }

    // Invalid value, return as-is
    return value;
  });
}

/**
 * Transform decorator that converts to Date and sets time to start of day (00:00:00)
 * Useful for date-only fields where time should be ignored
 *
 * @example
 * ```typescript
 * export class CreateUserDto {
 *   @IsDate()
 *   @ToDateOnly()
 *   birthDate: Date;
 * }
 * ```
 */
export function ToDateOnly(): PropertyDecorator {
  return Transform(({ value }): Date | unknown => {
    if (value === null || value === undefined) {
      return value;
    }

    let date: Date;

    if (value instanceof Date) {
      date = value;
    } else if (typeof value === 'string' || typeof value === 'number') {
      date = new Date(value);
      if (isNaN(date.getTime())) {
        return value;
      }
    } else {
      return value;
    }

    // Set to start of day in UTC (use UTC getters to avoid timezone shift)
    return new Date(
      Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 0, 0, 0, 0),
    );
  });
}
