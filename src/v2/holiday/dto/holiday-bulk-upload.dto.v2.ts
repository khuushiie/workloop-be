import { ApiProperty } from '@nestjs/swagger';

/**
 * Single row-level validation error encountered during bulk upload.
 */
export class BulkHolidayUploadErrorDtoV2 {
  @ApiProperty({
    example: 3,
    description: '1-indexed CSV row number (header = 1)',
  })
  row!: number;

  @ApiProperty({ example: 'Date', description: 'Field that failed validation' })
  field!: string;

  @ApiProperty({
    example: 'Date must be in YYYY-MM-DD format',
    description: 'Human readable validation message',
  })
  message!: string;
}

/**
 * Response for POST /v2/holiday/bulk-upload.
 *
 * The shape intentionally omits a top-level `success` / `message` envelope so
 * the frontend axios interceptor does not strip it to `.data`. Callers can
 * derive success from `successfulImports > 0` and surface a summary using the
 * provided `summary` field.
 */
export class BulkHolidayUploadResultDtoV2 {
  @ApiProperty({
    example: 10,
    description: 'Total rows detected in the CSV (excluding header)',
  })
  totalRecords!: number;

  @ApiProperty({
    example: 8,
    description: 'Number of holidays successfully persisted',
  })
  successfulImports!: number;

  @ApiProperty({
    example: 2,
    description: 'Number of rows that failed — sum of validation errors and duplicates',
  })
  failedImports!: number;

  @ApiProperty({
    type: [String],
    example: ['Diwali - A holiday "Diwali" already exists for date 2026-11-01 (2026)'],
    description:
      'Readable messages for rows skipped because a holiday already exists (same date + year) in the organization',
  })
  duplicates!: string[];

  @ApiProperty({ type: () => [BulkHolidayUploadErrorDtoV2] })
  errors!: BulkHolidayUploadErrorDtoV2[];

  @ApiProperty({
    example: 'Successfully imported 8 out of 10 records.',
    description: 'Human readable summary of the bulk upload outcome',
  })
  summary!: string;
}
