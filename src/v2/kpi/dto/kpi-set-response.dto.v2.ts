import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import { TimelineType } from '../schemas';
import { KpiResponseDtoV2 } from './kpi-response.dto.v2';

export class NestedKpiResponseDtoV2 extends OmitType(KpiResponseDtoV2, [
  'organizationId',
] as const) {}

export class KpiSetResponseDtoV2 {
  @ApiProperty({
    description: 'KPI Set ID',
    example: '507f1f77bcf86cd799439011',
  })
  id!: string;

  @ApiProperty({
    description: 'Organization ID this KPI Set belongs to',
    example: '507f1f77bcf86cd799439012',
  })
  organizationId!: string;

  @ApiProperty({
    description: 'Unique KPI Set code',
    example: 'SET-W-001',
  })
  code!: string;

  @ApiProperty({
    description: 'KPI Set name',
    example: 'Developer Weekly Goals',
  })
  name!: string;

  @ApiPropertyOptional({
    description: 'KPI Set description',
    example: 'Weekly performance goals for developers',
  })
  description?: string;

  @ApiProperty({
    description: 'Timeline/period type',
    example: TimelineType.WEEKLY,
    enum: TimelineType,
  })
  timeline!: TimelineType;

  @ApiProperty({
    description: 'Number of KPIs in this set',
    example: 5,
  })
  kpiCount!: number;

  @ApiProperty({
    description: 'Points awarded for completing this set',
    example: 10,
  })
  points!: number;

  @ApiPropertyOptional({
    description: 'Minimum number of KPIs to complete',
    example: 4,
  })
  minKpisToComplete?: number;

  @ApiProperty({
    description: 'Active status',
    example: true,
  })
  isActive!: boolean;

  @ApiPropertyOptional({
    description: 'Full KPI details (included when requested)',
    type: [NestedKpiResponseDtoV2],
  })
  kpis?: NestedKpiResponseDtoV2[];

  @ApiProperty({
    description: 'Creation timestamp',
    example: '2026-02-03T10:00:00.000Z',
  })
  createdAt!: Date;

  @ApiProperty({
    description: 'Last update timestamp',
    example: '2026-02-03T10:00:00.000Z',
  })
  updatedAt!: Date;
}
