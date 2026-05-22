import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMinSize,
  IsArray,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { IsObjectId } from '../../common/decorators/is-object-id.decorator';
import { ToDate } from '../../common/decorators/to-date.decorator';
import { KpiCompletionItemDtoV2 } from './kpi-completion-item.dto.v2';

export class CreateScoreDtoV2 {
  @ApiProperty({
    description: 'User ObjectId',
    example: '507f1f77bcf86cd799439011',
  })
  @IsNotEmpty()
  @IsObjectId()
  userId!: string;

  @ApiProperty({
    description: 'KPI Set ObjectId',
    example: '507f1f77bcf86cd799439012',
  })
  @IsNotEmpty()
  @IsObjectId()
  setId!: string;

  @ApiProperty({
    description: 'Array of KPI completion status',
    type: [KpiCompletionItemDtoV2],
    example: [
      { kpiId: '507f1f77bcf86cd799439013', isCompleted: true },
      { kpiId: '507f1f77bcf86cd799439014', isCompleted: false },
    ],
  })
  @IsNotEmpty()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => KpiCompletionItemDtoV2)
  kpiCompletionStatus!: KpiCompletionItemDtoV2[];

  @ApiProperty({
    description: 'Points earned',
    example: 8,
    minimum: 0,
  })
  @IsNotEmpty()
  @IsInt()
  @Min(0)
  pointsEarned!: number;

  @ApiProperty({
    description:
      'Period identifier (e.g., 2026-W05 for weekly, 2026-01 for monthly, 2026 for yearly)',
    example: '2026-W05',
    maxLength: 50,
  })
  @IsNotEmpty()
  @IsString()
  @MaxLength(50)
  @Matches(/^(\d{4}(-W\d{2}|-\d{2}))$|^\d{4}$/, {
    message: 'Period must be in format YYYY-WXX (weekly), YYYY-MM (monthly), or YYYY (yearly)',
  })
  period!: string;

  @ApiProperty({
    description: 'Period start date',
    example: '2026-02-03T00:00:00.000Z',
  })
  @IsNotEmpty()
  @ToDate()
  periodStart!: Date;

  @ApiProperty({
    description: 'Period end date',
    example: '2026-02-09T23:59:59.999Z',
  })
  @IsNotEmpty()
  @ToDate()
  periodEnd!: Date;

  @ApiPropertyOptional({
    description: 'Optional comment',
    example: 'Great progress this week!',
    maxLength: 2000,
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  comment?: string;
}
