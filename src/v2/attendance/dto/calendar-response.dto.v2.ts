import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/**
 * Single day data in calendar response (same as v1).
 */
export class CalendarDayDataDtoV2 {
  @ApiProperty({ example: 15 })
  day!: number;

  @ApiProperty({ example: '2026-01-15' })
  date!: string;

  @ApiProperty({
    example: 'P',
    description: 'Status code: P, A, HD, HL, OH, EL, SL, etc.',
  })
  status!: string;

  @ApiPropertyOptional()
  notes?: string;

  @ApiPropertyOptional({ description: 'Check-in time in ISO string (UTC)' })
  checkInTime?: string;

  @ApiPropertyOptional({ description: 'Check-out time in ISO string (UTC)' })
  checkOutTime?: string;

  @ApiPropertyOptional({ description: 'True if this day is a holiday' })
  isHoliday?: boolean;

  @ApiPropertyOptional({ description: 'Holiday name when isHoliday is true' })
  holidayName?: string;
}

/**
 * Holiday record in calendar response (same as v1).
 */
export class CalendarHolidayRecordDtoV2 {
  @ApiProperty()
  _id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ example: '2026-01-26T00:00:00.000Z' })
  date!: string;

  @ApiPropertyOptional()
  description?: string;

  @ApiProperty()
  isMandatory!: boolean;

  @ApiProperty()
  year!: number;
}

/**
 * Calendar API response (same shape as v1).
 */
export class CalendarResponseDtoV2 {
  @ApiProperty()
  month!: number;

  @ApiProperty()
  year!: number;

  @ApiProperty({ type: [CalendarDayDataDtoV2] })
  days!: CalendarDayDataDtoV2[];

  @ApiProperty({ type: [CalendarHolidayRecordDtoV2] })
  holidays!: CalendarHolidayRecordDtoV2[];
}
