import { ApiProperty } from '@nestjs/swagger';
import { ArrayMinSize, IsArray, IsNotEmpty, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { CreateScoreDtoV2 } from './create-score.dto.v2';

/**
 * Body for POST /v2/kpi/scores/bulk
 * Upserts multiple scores in one request: create if not exists, update if exists and PENDING.
 */
export class BulkUpsertScoresDtoV2 {
  @ApiProperty({
    description:
      'Array of score payloads (same shape as create score). For each item: create if no score for user+set+period, update if existing and PENDING.',
    type: [CreateScoreDtoV2],
  })
  @IsNotEmpty()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreateScoreDtoV2)
  scores!: CreateScoreDtoV2[];
}
