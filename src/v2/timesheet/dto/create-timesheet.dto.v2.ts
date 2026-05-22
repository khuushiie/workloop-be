import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsDate,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ToDate } from '../../common/decorators/to-date.decorator';

/**
 * Task item DTO for create/update timesheet
 */
export class TimesheetTaskDtoV2 {
  @ApiProperty({ description: 'Task name', example: 'Development' })
  @IsString()
  name!: string;

  @ApiProperty({
    description: 'Start time (UTC ISO string)',
    example: '2026-01-15T09:00:00.000Z',
  })
  @ToDate()
  @IsDate()
  startTime!: Date;

  @ApiProperty({
    description: 'End time (UTC ISO string)',
    example: '2026-01-15T13:00:00.000Z',
  })
  @ToDate()
  @IsDate()
  endTime!: Date;

  @ApiProperty({
    description: 'Hours worked',
    example: 4,
    minimum: 0,
    maximum: 24,
  })
  @IsNumber()
  @Min(0)
  @Max(24)
  hours!: number;

  @ApiPropertyOptional({ description: 'Task description', maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @ApiPropertyOptional({ description: 'Project name/code', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  project?: string;
}

/**
 * DTO for creating a timesheet (saved as draft)
 */
export class CreateTimesheetDtoV2 {
  @ApiProperty({
    description: 'Timesheet date (UTC ISO string)',
    example: '2026-01-15T00:00:00.000Z',
  })
  @ToDate()
  @IsDate()
  date!: Date;

  @ApiProperty({
    description: 'List of tasks for the day',
    type: () => [TimesheetTaskDtoV2],
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TimesheetTaskDtoV2)
  tasks!: TimesheetTaskDtoV2[];

  @ApiPropertyOptional({
    description:
      'Total work hours for the day. If provided, must match the sum of task hours; otherwise computed from tasks.',
    example: 8,
    minimum: 0,
    maximum: 24,
  })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(24)
  totalHours?: number;
}

/**
 * DTO for submitting a draft timesheet for approval
 */
export class SubmitTimesheetDtoV2 {}
