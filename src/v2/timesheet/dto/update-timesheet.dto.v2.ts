import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsArray, IsDate, IsOptional, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { ToOptionalDate } from '../../common/decorators/to-date.decorator';
import { TimesheetTaskDtoV2 } from './create-timesheet.dto.v2';

/**
 * DTO for updating a timesheet (only draft can be updated)
 */
export class UpdateTimesheetDtoV2 {
  @ApiPropertyOptional({
    description:
      'Timesheet date (UTC ISO string). Changing date must not conflict with another timesheet for the same day.',
    example: '2026-01-20T00:00:00.000Z',
  })
  @IsOptional()
  @ToOptionalDate()
  @IsDate()
  date?: Date;

  @ApiPropertyOptional({
    description: 'List of tasks for the day',
    type: [TimesheetTaskDtoV2],
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TimesheetTaskDtoV2)
  tasks?: TimesheetTaskDtoV2[];
}
