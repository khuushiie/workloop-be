import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { AssignmentStatusV2 } from '../schemas';

/**
 * DTO for querying paginated KPI assignment list
 * Used for GET /v2/kpi/set-assignments
 */
export class AssignmentListQueryDtoV2 {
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
    description: 'Filter by assignment status',
    enum: AssignmentStatusV2,
    example: AssignmentStatusV2.ACTIVE,
  })
  @IsOptional()
  @IsEnum(AssignmentStatusV2)
  status?: AssignmentStatusV2;
}
