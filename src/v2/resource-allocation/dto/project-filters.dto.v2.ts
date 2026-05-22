import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsDate, IsInt, IsOptional, IsString, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { ToDate } from '../../common/decorators/to-date.decorator';
import { ProjectV2 } from '../index';
import { IsObjectId } from 'src/v2/common';
import { Types } from 'mongoose';

export class ProjectFiltersDtoV2 {
  @ApiPropertyOptional({ description: 'Page number', default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({
    description: 'Items per page',
    default: 10,
    minimum: 1,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  limit?: number = 10;

  @ApiPropertyOptional({
    description: 'Search by project name or client',
    example: 'E-commerce',
  })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    description: 'Filter by industry domain',
    example: '507f1f77bcf86cd799439011',
  })
  @IsOptional()
  @IsObjectId()
  domain?: string;

  @ApiPropertyOptional({
    description: 'Filter by project status',
    example: '507f1f77bcf86cd799439011',
  })
  @IsOptional()
  @IsObjectId()
  status?: Types.ObjectId;

  @ApiPropertyOptional({
    description: 'Filter by project category',
    example: '507f1f77bcf86cd799439011',
  })
  @IsOptional()
  @IsObjectId()
  category?: Types.ObjectId;

  @ApiPropertyOptional({
    description: 'Filter projects starting from this date',
    example: '2026-01-01T00:00:00.000Z',
  })
  @IsOptional()
  @ToDate()
  @IsDate()
  startDate?: Date;

  @ApiPropertyOptional({
    description: 'Filter projects ending before this date',
    example: '2026-12-31T00:00:00.000Z',
  })
  @IsOptional()
  @ToDate()
  @IsDate()
  endDate?: Date;
}

class PaginationMetaDtoV2 {
  @ApiProperty({ example: 1 })
  page!: number;

  @ApiProperty({ example: 10 })
  limit!: number;

  @ApiProperty({ example: 50 })
  total!: number;

  @ApiProperty({ example: 5 })
  totalPages!: number;
}

export class ProjectListResponseDtoV2 {
  @ApiProperty({
    type: () => [ProjectV2],
    description: 'List of projects',
  })
  data!: ProjectV2[];

  @ApiProperty({
    type: PaginationMetaDtoV2,
    description: 'Pagination metadata',
  })
  pagination!: PaginationMetaDtoV2;
}

export class ProjectReportQueryDtoV2 {
  @ApiPropertyOptional({
    description: 'Start date for the report',
    example: '2026-01-01',
  })
  @IsOptional()
  @ToDate()
  @IsDate()
  startDate?: Date;

  @ApiPropertyOptional({
    description: 'End date for the report',
    example: '2026-12-31',
  })
  @IsOptional()
  @ToDate()
  @IsDate()
  endDate?: Date;

  @ApiPropertyOptional({ description: 'Search by user name or project' })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ description: 'Filter by industry domain' })
  @IsOptional()
  @IsObjectId()
  domain?: Types.ObjectId;

  @ApiPropertyOptional({ description: 'Filter by project category' })
  @IsOptional()
  @IsObjectId()
  category?: Types.ObjectId;

  @ApiPropertyOptional({ description: 'Filter by project status' })
  @IsOptional()
  @IsObjectId()
  status?: Types.ObjectId;

  @ApiPropertyOptional({ description: 'Filter by specific project role' })
  @IsOptional()
  @IsObjectId()
  role?: Types.ObjectId;
}
