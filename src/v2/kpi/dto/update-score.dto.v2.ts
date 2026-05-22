import { ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { CreateScoreDtoV2 } from './create-score.dto.v2';

export class UpdateScoreDtoV2 extends PartialType(
  OmitType(CreateScoreDtoV2, ['userId', 'setId', 'period'] as const),
) {
  @ApiPropertyOptional({
    description: 'Updated KPI completion status',
  })
  kpiCompletionStatus?: any[];

  @ApiPropertyOptional({
    description: 'Updated points earned',
    example: 9,
  })
  pointsEarned?: number;

  @ApiPropertyOptional({
    description: 'Updated period start date',
    example: '2026-02-03T00:00:00.000Z',
  })
  periodStart?: Date;

  @ApiPropertyOptional({
    description: 'Updated period end date',
    example: '2026-02-09T23:59:59.999Z',
  })
  periodEnd?: Date;

  @ApiPropertyOptional({
    description: 'Updated comment',
    example: 'Excellent performance!',
  })
  comment?: string;
}
