import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsDate,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import { ToDate } from '../../common/decorators/to-date.decorator';
import { IsObjectId } from '../../common/decorators/is-object-id.decorator';
import { Transform, Type } from 'class-transformer';
import { Types } from 'mongoose';

export class CreateResourceAllocationDtoV2 {
  @ApiPropertyOptional({
    description: 'Unique identifier for the allocation',
    example: '507f1f77bcf86cd799439011',
  })
  @IsOptional()
  @IsObjectId()
  id?: Types.ObjectId;

  @ApiProperty({
    description: 'User ID to be allocated',
    example: '507f191e810c19729de860ea',
  })
  @IsNotEmpty()
  @IsObjectId()
  userId!: Types.ObjectId;

  @ApiProperty({
    description: 'Target Project ID',
    example: '65a1b2c3d4e5f6a7b8c9d0e1',
  })
  @IsNotEmpty()
  @IsObjectId()
  projectId!: Types.ObjectId;

  @ApiProperty({
    description: 'Admin/Manager User ID who assigned the resource',
    example: '507f191e810c19729de860eb',
  })
  @IsOptional()
  @IsObjectId()
  assignedBy?: Types.ObjectId;

  @ApiProperty({
    description: 'Workload percentage (1-100)',
    example: 50,
    minimum: 1,
    maximum: 100,
  })
  @IsNotEmpty()
  @IsInt({ message: 'Allocation percentage must be a whole number' })
  @Min(1, { message: 'Allocation must be at least 1%' })
  @Max(100, { message: 'Allocation must be less than equal to 100%' })
  allocationPercentage!: number;

  @ApiProperty({
    description: 'Start date of allocation (UTC)',
    example: '2026-03-01T00:00:00.000Z',
  })
  @IsNotEmpty()
  @ToDate()
  @IsDate()
  startDate!: Date;

  @ApiProperty({
    description: 'End date of allocation (UTC)',
    example: '2026-06-30T00:00:00.000Z',
  })
  @IsNotEmpty()
  @ToDate()
  @IsDate()
  endDate!: Date;

  @ApiProperty({
    description: 'Role within the project',
    example: '507f191e810c19729de860ea',
  })
  @IsNotEmpty()
  @IsObjectId()
  projectRole!: Types.ObjectId;

  @ApiPropertyOptional({
    description: 'grade',
    example: '507f191e810c19729de860ea',
  })
  @IsOptional()
  @IsObjectId()
  grade?: Types.ObjectId;
}

/**
 * DTO for updating an existing resource allocation
 */
export class UpdateResourceAllocationDtoV2 {
  @ApiPropertyOptional({
    description: 'Allocation ID to update',
    example: '507f1f77bcf86cd799439011',
  })
  @IsOptional()
  @IsObjectId()
  id?: Types.ObjectId;

  @ApiProperty({
    description: 'User ID associated with the allocation',
    example: '507f191e810c19729de860ea',
  })
  @IsNotEmpty()
  @IsObjectId()
  userId!: Types.ObjectId;

  @ApiProperty({
    description: 'Project ID associated with the allocation',
    example: '65a1b2c3d4e5f6a7b8c9d0e1',
  })
  @IsNotEmpty()
  @IsObjectId()
  projectId!: Types.ObjectId;

  @ApiProperty({
    description: 'Updated workload percentage',
    example: 100,
    minimum: 1,
  })
  @IsNotEmpty()
  @IsNumber()
  @Min(1, { message: 'Allocation must be at least 1%' })
  allocationPercentage!: number;

  @ApiProperty({
    description: 'New start date (UTC)',
    example: '2026-03-15T00:00:00.000Z',
  })
  @IsNotEmpty()
  @ToDate()
  @IsDate()
  startDate!: Date;

  @ApiProperty({
    description: 'New end date (UTC)',
    example: '2026-08-15T00:00:00.000Z',
  })
  @IsNotEmpty()
  @ToDate()
  @IsDate()
  endDate!: Date;

  @ApiProperty({
    description: 'Updated project role',
    example: '507f191e810c19729de860ea',
  })
  @IsNotEmpty()
  @IsObjectId()
  projectRole!: Types.ObjectId;

  @ApiPropertyOptional({
    description: 'Resource grade',
    example: '507f191e810c19729de860ea',
  })
  @IsOptional()
  @IsObjectId()
  grade?: Types.ObjectId;
}

export class ResourceReportQueryDtoV2 {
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

  @ApiPropertyOptional({
    description: 'Comma separated User IDs',
    type: String,
    example: '507f1f77bcf86cd799439011,507f1f77bcf86cd799439012',
  })
  @IsOptional()
  @IsArray()
  @Transform(({ value }) => {
    if (Array.isArray(value)) return value;
    return typeof value === 'string' ? value.split(',').map((id) => id.trim()) : [];
  })
  userIds?: string[];

  @ApiPropertyOptional({ description: 'Search by user name or project' })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ description: 'Filter by specific project role' })
  @IsOptional()
  @IsObjectId()
  role?: Types.ObjectId;
}

export class ResourceAllocationQueryDtoV2 {
  @ApiPropertyOptional({
    description: 'Comma separated User IDs',
    type: String,
  })
  @IsOptional()
  @IsArray()
  @Transform(({ value }) => {
    if (Array.isArray(value)) return value;
    return typeof value === 'string' ? value.split(',').map((id) => id.trim()) : [];
  })
  userIds?: string[];

  @ApiPropertyOptional({ description: 'Search by name or project' })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ description: 'Filter by project role' })
  @IsOptional()
  @IsObjectId()
  role?: Types.ObjectId;

  @ApiPropertyOptional({ description: 'Filter by user designation' })
  @IsOptional()
  @IsObjectId()
  designation?: Types.ObjectId;

  @ApiPropertyOptional({ description: 'Filter by start date' })
  @IsOptional()
  @ToDate()
  @IsDate()
  startDate?: Date;

  @ApiPropertyOptional({ description: 'Filter by end date' })
  @IsOptional()
  @ToDate()
  @IsDate()
  endDate?: Date;

  @ApiPropertyOptional({
    description: 'Filter by allocation status',
    type: Boolean,
  })
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  isAllocated?: boolean;

  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 10 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  limit?: number = 10;
}
