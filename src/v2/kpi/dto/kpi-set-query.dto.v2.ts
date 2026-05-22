import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsEnum, IsOptional } from 'class-validator';
import { TimelineType } from '../schemas';

/**
 * DTO for querying KPI sets with filters
 * Used for GET /v2/kpi/kpi-sets
 */
export class KpiSetQueryDtoV2 {
  @ApiPropertyOptional({
    description: 'Filter by timeline/period',
    enum: TimelineType,
    example: TimelineType.WEEKLY,
  })
  @IsOptional()
  @IsEnum(TimelineType)
  period?: TimelineType;

  @ApiPropertyOptional({
    description: 'Filter by active status',
    example: true,
    default: true,
  })
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  isActive?: boolean;

  @ApiPropertyOptional({
    description: 'Include populated KPI details',
    example: true,
    default: false,
  })
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  includeKpis?: boolean;
}
