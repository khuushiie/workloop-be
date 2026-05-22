import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNumber, IsOptional, IsString, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';

/**
 * Query DTO for GET /v2/attendance/calendar
 * Same shape as v1: month, year, optional userId (allowed only with REPORTS_ATTENDANCE_MANAGE).
 */
export class CalendarQueryDtoV2 {
  @ApiPropertyOptional({
    description:
      'User ID to fetch calendar for. If omitted or user lacks REPORTS_ATTENDANCE_MANAGE, uses current user.',
  })
  @IsOptional()
  @IsString()
  userId?: string;

  @ApiProperty({
    example: 1,
    minimum: 1,
    maximum: 12,
    description: 'Month (1-12)',
  })
  @IsNumber()
  @Min(1)
  @Max(12)
  @Type(() => Number)
  month!: number;

  @ApiProperty({ example: 2026, description: 'Year' })
  @IsNumber()
  @Type(() => Number)
  year!: number;
}
