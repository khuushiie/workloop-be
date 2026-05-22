import { ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { CreateKpiSetDtoV2 } from './create-kpi-set.dto.v2';
import { TimelineType } from '../schemas';

export class UpdateKpiSetDtoV2 extends PartialType(CreateKpiSetDtoV2) {
  @ApiPropertyOptional({
    description: 'Unique KPI Set code',
    example: 'SET-W-001',
  })
  code?: string;

  @ApiPropertyOptional({
    description: 'KPI Set name',
    example: 'Developer Weekly Goals',
  })
  name?: string;

  @ApiPropertyOptional({
    description: 'KPI Set description',
    example: 'Weekly performance goals for developers',
  })
  description?: string;

  @ApiPropertyOptional({
    description: 'Timeline/period type',
    example: TimelineType.WEEKLY,
    enum: TimelineType,
  })
  timeline?: TimelineType;

  @ApiPropertyOptional({
    description: 'Array of KPI ObjectIds (1-20 KPIs)',
    example: ['507f1f77bcf86cd799439011', '507f1f77bcf86cd799439012'],
    type: [String],
  })
  kpiIds?: string[];

  @ApiPropertyOptional({
    description: 'Points awarded for completing this set',
    example: 10,
  })
  points?: number;

  @ApiPropertyOptional({
    description: 'Minimum number of KPIs to complete',
    example: 4,
  })
  minKpisToComplete?: number;

  @ApiPropertyOptional({
    description: 'Active status',
    example: true,
  })
  isActive?: boolean;
}
