import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { ToOptionalDate } from '../../common/decorators/to-date.decorator';
import { IsObjectId } from '../../common/decorators/is-object-id.decorator';
import { RegularizationResponseDtoV2 } from './regularization-response.dto.v2';

/**
 * Query DTO for regularization report (same filters as v1)
 */
export class RegularizationReportQueryDtoV2 {
  @ApiPropertyOptional({
    description: 'Filter by user ID',
    example: '507f1f77bcf86cd799439011',
  })
  @IsOptional()
  @IsObjectId()
  userId?: string;

  @ApiPropertyOptional({
    description: 'Filter by department (ObjectId from master config)',
    example: '507f1f77bcf86cd799439012',
  })
  @IsOptional()
  @IsObjectId()
  department?: string;

  @ApiPropertyOptional({
    description:
      'Filter by status (comma-separated workflow status codes). Optional: when omitted, returns data for all statuses.',
    example: 'pending_l1,approved',
  })
  @IsOptional()
  @IsString()
  status?: string;

  @ApiPropertyOptional({
    description: 'Filter by regularization type (ObjectId from master config)',
    example: '507f1f77bcf86cd799439011',
  })
  @IsOptional()
  @IsObjectId()
  regularizationType?: string;

  @ApiPropertyOptional({
    description: 'Filter by date range start (UTC)',
    example: '2026-01-01T00:00:00.000Z',
  })
  @IsOptional()
  @ToOptionalDate()
  startDate?: Date;

  @ApiPropertyOptional({
    description: 'Filter by date range end (UTC)',
    example: '2026-01-31T23:59:59.999Z',
  })
  @IsOptional()
  @ToOptionalDate()
  endDate?: Date;

  @ApiPropertyOptional({
    description: 'Filter by month in YYYY-MM format',
    example: '2026-01',
  })
  @IsOptional()
  @IsString()
  month?: string;

  @ApiPropertyOptional({ description: 'Filter by year', example: '2026' })
  @IsOptional()
  @IsString()
  year?: string;

  @ApiPropertyOptional({ example: 1, minimum: 1, default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ example: 10, minimum: 1, maximum: 100, default: 10 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 10;
}

/**
 * Stats portion of regularization report (counts by status)
 */
export class RegularizationReportStatsDtoV2 {
  @ApiProperty({ description: 'Total number of regularization requests' })
  total!: number;

  @ApiProperty({ description: 'Number of pending requests' })
  pending!: number;

  @ApiProperty({ description: 'Number of approved requests' })
  approved!: number;

  @ApiProperty({ description: 'Number of rejected requests' })
  rejected!: number;

  @ApiProperty({
    description: 'Approval rate as percentage string',
    example: '75.50',
  })
  approvalRate!: string;
}

/**
 * Pagination portion of regularization report
 */
export class RegularizationReportPaginationDtoV2 {
  @ApiProperty({ description: 'Total number of items' })
  total!: number;

  @ApiProperty({ description: 'Current page' })
  page!: number;

  @ApiProperty({ description: 'Items per page' })
  limit!: number;

  @ApiProperty({ description: 'Total pages' })
  totalPages!: number;
}

/**
 * Summary portion (same as stats with approvalRate as percentage string)
 */
export class RegularizationReportSummaryDtoV2 {
  @ApiProperty({ description: 'Total requests' })
  totalRequests!: number;

  @ApiProperty({ description: 'Pending requests' })
  pendingRequests!: number;

  @ApiProperty({ description: 'Approved requests' })
  approvedRequests!: number;

  @ApiProperty({ description: 'Rejected requests' })
  rejectedRequests!: number;

  @ApiProperty({ description: 'Approval rate with %', example: '75.50%' })
  approvalRate!: string;
}

/**
 * Response DTO for regularization report (paginated list without stats)
 */
export class RegularizationReportResponseDtoV2 {
  @ApiProperty({
    description: 'Paginated list of regularization requests with workflow info',
    type: [RegularizationResponseDtoV2],
  })
  requests!: RegularizationResponseDtoV2[];

  @ApiProperty({
    description: 'Pagination metadata',
    type: RegularizationReportPaginationDtoV2,
  })
  pagination!: RegularizationReportPaginationDtoV2;
}
