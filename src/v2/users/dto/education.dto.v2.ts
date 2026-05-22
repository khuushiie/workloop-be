import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsDate, IsNotEmpty, IsNumber, IsOptional, IsString } from 'class-validator';
import { ToOptionalDate } from '../../common/decorators/to-date.decorator';
import { IsObjectId } from '../../common/decorators/is-object-id.decorator';

// ============================================
// EDUCATION DTOs
// ============================================

export class CreateEducationDtoV2 {
  @ApiProperty({ example: '507f1f77bcf86cd799439010' })
  @IsObjectId()
  userId!: string;

  @ApiProperty({ example: 'MIT' })
  @IsString()
  @IsNotEmpty()
  institutionName!: string;

  @ApiPropertyOptional({ example: 'Computer Science' })
  @IsOptional()
  @IsString()
  discipline?: string;

  @ApiPropertyOptional({ example: '2016-07-01' })
  @IsOptional()
  @ToOptionalDate()
  @IsDate()
  startDate?: string;

  @ApiPropertyOptional({ example: '2020-06-30' })
  @IsOptional()
  @ToOptionalDate()
  @IsDate()
  endDate?: string;

  @ApiPropertyOptional({ example: 'A' })
  @IsOptional()
  @IsString()
  grade?: string;

  @ApiPropertyOptional({ example: 85.5 })
  @IsOptional()
  @IsNumber()
  percentage?: number;

  @ApiPropertyOptional({ example: 'Gap year for travel' })
  @IsOptional()
  @IsString()
  explainBreaks?: string;
}

export class UpdateEducationDtoV2 {
  @ApiPropertyOptional({ example: 'MIT' })
  @IsOptional()
  @IsString()
  institutionName?: string;

  @ApiPropertyOptional({ example: 'Computer Science' })
  @IsOptional()
  @IsString()
  discipline?: string;

  @ApiPropertyOptional({ example: '2016-07-01' })
  @IsOptional()
  @ToOptionalDate()
  @IsDate()
  startDate?: string;

  @ApiPropertyOptional({ example: '2020-06-30' })
  @IsOptional()
  @ToOptionalDate()
  @IsDate()
  endDate?: string;

  @ApiPropertyOptional({ example: 'A' })
  @IsOptional()
  @IsString()
  grade?: string;

  @ApiPropertyOptional({ example: 85.5 })
  @IsOptional()
  @IsNumber()
  percentage?: number;

  @ApiPropertyOptional({ example: 'Gap year for travel' })
  @IsOptional()
  @IsString()
  explainBreaks?: string;
}

export class EducationResponseDtoV2 {
  @ApiProperty({ example: '507f1f77bcf86cd799439080' })
  id!: string;

  @ApiProperty({ example: '507f1f77bcf86cd799439010' })
  userId!: string;

  @ApiProperty({ example: 'MIT' })
  institutionName!: string;

  @ApiPropertyOptional({ example: 'Computer Science' })
  discipline?: string;

  @ApiPropertyOptional({ example: '2016-07-01T00:00:00.000Z' })
  startDate?: string;

  @ApiPropertyOptional({ example: '2020-06-30T00:00:00.000Z' })
  endDate?: string;

  @ApiPropertyOptional({ example: 'A' })
  grade?: string;

  @ApiPropertyOptional({ example: 85.5 })
  percentage?: number;

  @ApiPropertyOptional({ example: 'Gap year for travel' })
  explainBreaks?: string;
}
