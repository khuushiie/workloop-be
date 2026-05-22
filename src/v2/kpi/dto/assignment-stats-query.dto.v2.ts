import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString } from 'class-validator';
import { TimelineType } from '../schemas';

/**
 * DTO for querying assignment statistics
 * Used for GET /v2/kpi/set-assignments/stats
 */
export class AssignmentStatsQueryDtoV2 {
  @ApiPropertyOptional({
    description: 'Filter stats by department',
    example: 'IT',
  })
  @IsOptional()
  @IsString()
  department?: string;

  @ApiPropertyOptional({
    description: 'Filter by timeline',
    enum: TimelineType,
    example: TimelineType.WEEKLY,
  })
  @IsOptional()
  @IsEnum(TimelineType)
  timeline?: TimelineType;
}
