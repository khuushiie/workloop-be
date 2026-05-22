import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { IsObjectId } from '../../common';

/**
 * Query DTO for organization table Excel download.
 * Reuses same filter as list API (search, status) without pagination.
 */
export class OrganizationExcelQueryDtoV2 {
  @ApiPropertyOptional({
    description: 'Search by organization name or email',
  })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    description: 'Filter by status (MasterConfig ObjectId)',
    example: '60d5ecb8b392d70f0069b2b5',
  })
  @IsOptional()
  @IsObjectId()
  status?: string;

  @ApiPropertyOptional({
    description: 'Max rows to export (default 10000)',
    default: 10000,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  limit?: number = 10000;
}
