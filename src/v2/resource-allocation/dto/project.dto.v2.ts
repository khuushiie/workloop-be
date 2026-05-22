import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsDate,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';
import { ToDate } from '../../common/decorators/to-date.decorator';
import { IsObjectId } from '../../common/decorators/is-object-id.decorator';
import { Types } from 'mongoose';
import { Type } from 'class-transformer';

export class CreateProjectDtoV2 {
  @ApiProperty({
    description: 'Name of the project',
    example: 'E-commerce Platform',
  })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({
    description: 'Detailed project description',
    example: 'Building a B2B marketplace',
  })
  @IsNotEmpty()
  @IsString()
  description!: string;

  @ApiProperty({ description: 'Name of the client', example: 'Acme Corp' })
  @IsString()
  @IsNotEmpty()
  clientName!: string;

  @ApiProperty({ description: 'Project capacity/man-hours', example: 100 })
  @IsNumber()
  @Min(0)
  capacity!: number;

  @ApiProperty({
    description: 'Project start date',
    example: '2026-02-01T00:00:00.000Z',
  })
  @IsNotEmpty()
  @ToDate()
  @IsDate()
  startDate!: Date;

  @ApiProperty({
    description: 'Project end date',
    example: '2026-12-31T00:00:00.000Z',
  })
  @IsNotEmpty()
  @ToDate()
  @IsDate()
  endDate!: Date;

  @ApiProperty({
    description: 'Industry domain',
    example: '507f1f77bcf86cd799439011',
  })
  @IsNotEmpty()
  @IsObjectId()
  domain!: Types.ObjectId;

  @ApiProperty({
    description: 'Current project status',
    example: '507f1f77bcf86cd799439011',
  })
  @IsNotEmpty()
  @IsObjectId()
  status!: Types.ObjectId;

  @ApiProperty({
    description: 'Point of Contact User ID',
    example: '507f1f77bcf86cd799439011',
  })
  @IsNotEmpty()
  @IsObjectId()
  poc!: Types.ObjectId;

  @ApiProperty({
    description: 'Priority level',
    example: '507f1f77bcf86cd799439011',
  })
  @IsNotEmpty()
  @IsObjectId()
  priority!: Types.ObjectId;

  @ApiProperty({ description: 'Is the project billable?', example: true })
  @IsBoolean()
  billable!: boolean;

  @ApiProperty({
    description: 'Project category',
    example: '507f1f77bcf86cd799439011',
  })
  @IsNotEmpty()
  @IsObjectId()
  category!: Types.ObjectId;

  @ApiProperty({
    description: 'Creator User ID',
    example: '507f1f77bcf86cd799439011',
  })
  @IsOptional()
  @IsObjectId()
  createdBy?: Types.ObjectId;

  @ApiPropertyOptional({
    description: 'Reason for inactivity',
    example: 'Budget cuts',
  })
  @IsOptional()
  @IsString()
  inActiveReason?: string;
}

export class UpdateAllocationsDtoV2 {
  @ApiPropertyOptional({
    description: 'Allocation Record ID',
    example: '507f1f77bcf86cd799439015',
  })
  @IsOptional()
  @IsObjectId()
  id?: Types.ObjectId;

  @ApiProperty({
    description: 'User ID to allocate',
    example: '507f1f77bcf86cd799439016',
  })
  @IsNotEmpty()
  @IsObjectId()
  userId!: Types.ObjectId;

  @ApiProperty({
    description: 'Percentage of user bandwidth',
    example: 100,
    minimum: 1,
  })
  @IsNotEmpty()
  @IsNumber()
  @Min(1, { message: 'Allocation must be at least 1%' })
  allocationPercentage!: number;

  @ApiProperty({
    description: 'Allocation start date',
    example: '2026-02-01T00:00:00.000Z',
  })
  @IsNotEmpty()
  @ToDate()
  @IsDate()
  startDate!: Date;

  @ApiProperty({
    description: 'Allocation end date',
    example: '2026-06-01T00:00:00.000Z',
  })
  @IsNotEmpty()
  @ToDate()
  @IsDate()
  endDate!: Date;

  @ApiProperty({
    description: 'Role within the project',
    example: '507f1f77bcf86cd799439011',
  })
  @IsNotEmpty()
  @IsObjectId()
  projectRole!: Types.ObjectId;

  @ApiPropertyOptional({
    description: 'Employee grade level',
    example: '507f1f77bcf86cd799439011',
  })
  @IsOptional()
  @IsObjectId()
  grade?: Types.ObjectId;
}

export class UpdateProjectDtoV2 {
  @ApiProperty({
    description: 'Name of the project',
    example: 'E-commerce Platform',
  })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({
    description: 'Detailed project description',
    example: 'Building a B2B marketplace',
  })
  @IsNotEmpty()
  @IsString()
  description!: string;

  @ApiProperty({ description: 'Name of the client', example: 'Acme Corp' })
  @IsString()
  @IsNotEmpty()
  clientName!: string;

  @ApiProperty({ description: 'Project man-hour capacity', example: 150 })
  @IsNumber()
  @Min(0)
  capacity!: number;

  @ApiProperty({
    description: 'Project start date',
    example: '2026-02-01T00:00:00.000Z',
  })
  @IsNotEmpty()
  @ToDate()
  @IsDate()
  startDate!: Date;

  @ApiProperty({
    description: 'Project end date',
    example: '2026-12-31T00:00:00.000Z',
  })
  @IsNotEmpty()
  @ToDate()
  @IsDate()
  endDate!: Date;

  @ApiProperty({
    description: 'Industry domain',
    example: '507f1f77bcf86cd799439011',
  })
  @IsNotEmpty()
  @IsObjectId()
  domain!: Types.ObjectId;

  @ApiProperty({
    description: 'Project status',
    example: '507f1f77bcf86cd799439011',
  })
  @IsNotEmpty()
  @IsObjectId()
  status!: Types.ObjectId;

  @ApiProperty({
    description: 'Point of Contact User ID',
    example: '507f1f77bcf86cd799439011',
  })
  @IsNotEmpty()
  @IsObjectId()
  poc!: Types.ObjectId;

  @ApiProperty({
    description: 'Priority level',
    example: '507f1f77bcf86cd799439011',
  })
  @IsNotEmpty()
  @IsObjectId()
  priority!: Types.ObjectId;

  @ApiProperty({ description: 'Is the project billable?', example: true })
  @IsBoolean()
  billable!: boolean;

  @ApiProperty({
    description: 'Project category',
    example: '507f1f77bcf86cd799439011',
  })
  @IsNotEmpty()
  @IsObjectId()
  category!: Types.ObjectId;

  @ApiPropertyOptional({
    description: 'Reason for inactivity',
    example: 'Project completed',
  })
  @IsOptional()
  @IsString()
  inActiveReason?: string;

  @ApiPropertyOptional({
    type: [UpdateAllocationsDtoV2],
    description: 'List of resource allocations',
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => UpdateAllocationsDtoV2)
  allocatedResources?: UpdateAllocationsDtoV2[];
}
