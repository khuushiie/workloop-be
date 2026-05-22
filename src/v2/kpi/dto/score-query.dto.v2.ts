import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { IsObjectId } from '../../common/decorators/is-object-id.decorator';
import { ToDate } from '../../common/decorators/to-date.decorator';
import { ApprovalStatusV2 } from '../schemas';

export class ScoreQueryDtoV2 {
  @ApiPropertyOptional({
    description: 'Filter by user ID',
    example: '507f1f77bcf86cd799439011',
  })
  @IsOptional()
  @IsObjectId()
  userId?: string;

  @ApiPropertyOptional({
    description: 'Filter by set ID',
    example: '507f1f77bcf86cd799439012',
  })
  @IsOptional()
  @IsObjectId()
  setId?: string;

  @ApiPropertyOptional({
    description: 'Filter by period',
    example: '2026-W05',
  })
  @IsOptional()
  @IsString()
  period?: string;

  @ApiPropertyOptional({
    description: 'Filter by approval status',
    example: ApprovalStatusV2.PENDING,
    enum: ApprovalStatusV2,
  })
  @IsOptional()
  @IsEnum(ApprovalStatusV2)
  approvalStatus?: ApprovalStatusV2;

  @ApiPropertyOptional({
    description: 'Filter by period start date (from)',
    example: '2026-02-01T00:00:00.000Z',
  })
  @IsOptional()
  @ToDate()
  periodStartFrom?: Date;

  @ApiPropertyOptional({
    description: 'Filter by period start date (to)',
    example: '2026-02-28T23:59:59.999Z',
  })
  @IsOptional()
  @ToDate()
  periodStartTo?: Date;

  @ApiPropertyOptional({
    description: 'Filter by period end date (from)',
    example: '2026-02-01T00:00:00.000Z',
  })
  @IsOptional()
  @ToDate()
  periodEndFrom?: Date;

  @ApiPropertyOptional({
    description: 'Filter by period end date (to)',
    example: '2026-02-28T23:59:59.999Z',
  })
  @IsOptional()
  @ToDate()
  periodEndTo?: Date;

  @ApiPropertyOptional({
    description: 'Page number',
    example: 1,
    default: 1,
    minimum: 1,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({
    description: 'Items per page',
    example: 10,
    default: 10,
    minimum: 1,
    maximum: 100,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @ApiPropertyOptional({
    description: 'Sort by field',
    example: 'createdAt',
    enum: ['createdAt', 'periodStart', 'pointsEarned'],
    default: 'createdAt',
  })
  @IsOptional()
  @IsString()
  sortBy?: string;

  @ApiPropertyOptional({
    description: 'Sort order',
    example: 'desc',
    enum: ['asc', 'desc'],
    default: 'desc',
  })
  @IsOptional()
  @IsString()
  sortOrder?: 'asc' | 'desc';
}
