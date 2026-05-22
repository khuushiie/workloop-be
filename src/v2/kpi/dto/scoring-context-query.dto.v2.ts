import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsNotEmpty, IsString } from 'class-validator';
import { IsObjectId } from '../../common/decorators/is-object-id.decorator';
import { ToDate } from '../../common/decorators/to-date.decorator';
import { TimelineType } from '../schemas';

/**
 * Query for GET /v2/kpi/scoring-context
 * Fetches all assigned sets (with KPIs) and existing scores for the user and period in one call.
 */
export class ScoringContextQueryDtoV2 {
  @ApiProperty({ description: 'User ID', example: '507f1f77bcf86cd799439011' })
  @IsNotEmpty()
  @IsObjectId()
  userId!: string;

  @ApiProperty({
    description: 'Period start (inclusive)',
    example: '2026-02-03T00:00:00.000Z',
  })
  @IsNotEmpty()
  @ToDate()
  periodStart!: Date;

  @ApiProperty({
    description: 'Period end (inclusive)',
    example: '2026-02-09T23:59:59.999Z',
  })
  @IsNotEmpty()
  @ToDate()
  periodEnd!: Date;

  @ApiProperty({
    description: 'Timeline filter for assigned sets',
    enum: TimelineType,
    example: TimelineType.WEEKLY,
  })
  @IsNotEmpty()
  @IsString()
  @IsEnum(TimelineType)
  timeline!: TimelineType;
}
