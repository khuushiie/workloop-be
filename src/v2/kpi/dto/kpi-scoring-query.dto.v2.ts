import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { AssignmentStatusV2 } from '../schemas';

/**
 * DTO for KPI Scoring page list
 * GET /v2/kpi/kpi-scoring
 * Role-based: Admin/SuperAdmin see all; Reporting/Functional managers see only direct reportees; others see none.
 */
export class KpiScoringQueryDtoV2 {
  @ApiPropertyOptional({
    description: 'Page number',
    example: 1,
    minimum: 1,
    default: 1,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({
    description: 'Items per page',
    example: 10,
    minimum: 1,
    maximum: 100,
    default: 10,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 10;

  @ApiPropertyOptional({
    description: 'Search by user name, email, or employee ID',
    example: 'john',
  })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    description: 'Filter by department',
    example: 'IT',
  })
  @IsOptional()
  @IsString()
  department?: string;

  @ApiPropertyOptional({
    description: 'Filter by reporting manager user ID',
  })
  @IsOptional()
  @IsString()
  reportingManager?: string;

  @ApiPropertyOptional({
    description: 'Filter by functional manager user ID',
  })
  @IsOptional()
  @IsString()
  functionalManager?: string;

  @ApiPropertyOptional({
    description: 'Filter by assignment status',
    enum: AssignmentStatusV2,
    example: AssignmentStatusV2.ACTIVE,
  })
  @IsOptional()
  status?: AssignmentStatusV2;
}
