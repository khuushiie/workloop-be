import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsEnum, IsOptional } from 'class-validator';
import { TimesheetQueryStatus } from '../../common/constants/timesheet.constants';
import { Transform } from 'class-transformer';
import { SearchQueryDto } from '../../common/dto';
import { IsObjectId } from '../../common/decorators/is-object-id.decorator';
import { ToOptionalDate } from '../../common/decorators/to-date.decorator';

/**
 * Query DTO for filtering timesheets
 */
export class TimesheetQueryDtoV2 extends SearchQueryDto {
  @ApiPropertyOptional({
    description: 'Filter by user ID',
    example: '507f1f77bcf86cd799439011',
  })
  @IsOptional()
  @IsObjectId()
  userId?: string;

  @ApiPropertyOptional({
    description: 'Filter timesheets from this date (UTC)',
    example: '2026-01-01T00:00:00.000Z',
  })
  @IsOptional()
  @ToOptionalDate()
  startDate?: Date;

  @ApiPropertyOptional({
    description: 'Filter timesheets until this date (UTC)',
    example: '2026-01-31T23:59:59.999Z',
  })
  @IsOptional()
  @ToOptionalDate()
  endDate?: Date;

  // No actorId filter — approval uses groups with multiple actors and skippable
  // groups (same pattern as leave and AR modules).

  @ApiPropertyOptional({
    description:
      'Filter by department (ObjectId). Returns timesheets for users in this department.',
    example: '507f1f77bcf86cd799439012',
  })
  @IsOptional()
  @IsObjectId()
  department?: string;

  @ApiPropertyOptional({
    description: 'If true, returns only reportees timesheets (for managers)',
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => value === 'true' || value === true)
  reporteesOnly?: boolean;

  @ApiPropertyOptional({
    description: 'Filter by status. Use "pending" to match all pending_seq_X statuses.',
    enum: TimesheetQueryStatus,
    example: TimesheetQueryStatus.PENDING,
  })
  @IsOptional()
  @IsEnum(TimesheetQueryStatus)
  status?: TimesheetQueryStatus;
}
