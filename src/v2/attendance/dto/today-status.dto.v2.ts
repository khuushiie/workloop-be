import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AttendanceStatus } from '../../common/constants';
import { BreakResponseDtoV2 } from './attendance-response.dto.v2';
import { IsDateString, IsOptional } from 'class-validator';

/**
 * Response DTO for today's attendance status
 *
 * All times are returned in UTC format (ISO 8601)
 * Frontend is responsible for converting to local timezone for display
 */
export class TodayStatusResponseDtoV2 {
  @ApiProperty({
    description: 'Current attendance status',
    enum: AttendanceStatus,
    example: AttendanceStatus.PRESENT,
  })
  status!: AttendanceStatus | string;

  @ApiProperty({
    description: 'Human-readable status message',
    example: 'Checked in for today',
  })
  message!: string;

  @ApiProperty({
    description: 'Whether user can check in',
    example: false,
  })
  canCheckIn!: boolean;

  @ApiProperty({
    description: 'Whether user can check out',
    example: true,
  })
  canCheckOut!: boolean;

  @ApiProperty({
    description: 'Whether user can start a break',
    example: true,
  })
  canStartBreak!: boolean;

  @ApiProperty({
    description: 'Whether user can end a break',
    example: false,
  })
  canEndBreak!: boolean;

  @ApiPropertyOptional({
    description: 'Attendance record ID (null if not checked in)',
    example: '507f1f77bcf86cd799439011',
  })
  id?: string | null;

  @ApiPropertyOptional({
    description: 'Check-in time in UTC (ISO 8601)',
    example: '2026-01-19T03:30:00.000Z',
  })
  checkInTime?: Date | null;

  @ApiPropertyOptional({
    description: 'Check-out time in UTC (ISO 8601)',
    example: '2026-01-19T12:30:00.000Z',
  })
  checkOutTime?: Date | null;

  @ApiProperty({
    description: 'Total work hours (including breaks)',
    example: 8.5,
  })
  totalWorkHours!: number;

  @ApiProperty({
    description: 'Total break hours',
    example: 1.0,
  })
  totalBreakHours!: number;

  @ApiProperty({
    description: 'Net work hours (total - breaks)',
    example: 7.5,
  })
  netWorkHours!: number;

  @ApiProperty({
    description: 'List of breaks taken today',
    type: [BreakResponseDtoV2],
  })
  breaks!: BreakResponseDtoV2[];

  @ApiPropertyOptional({
    description: 'Currently active break (if any)',
    type: BreakResponseDtoV2,
  })
  activeBreak?: BreakResponseDtoV2 | null;

  @ApiPropertyOptional({
    description: 'Notes for the attendance',
    example: 'Working from office',
  })
  notes?: string;

  @ApiProperty({
    description: 'Attendance date in UTC (YYYY-MM-DD format at 00:00:00 UTC)',
    example: '2026-01-19T00:00:00.000Z',
  })
  date!: Date;
}

/**
 * Query DTO for today-status endpoint
 *
 * Accepts the date in YYYY-MM-DD format
 * This allows checking status for any date, not just "today"
 */
export class TodayStatusQueryDtoV2 {
  @ApiPropertyOptional({
    description:
      'Date in YYYY-MM-DD format (defaults to current UTC date). ' +
      'Frontend should send the logical date the user is interested in.',
    example: '2026-01-19',
  })
  @IsOptional()
  @IsDateString()
  date?: string;
}
