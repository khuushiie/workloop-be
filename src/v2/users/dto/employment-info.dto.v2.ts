import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsDate, IsOptional, IsString } from 'class-validator';
import { ToDate, ToOptionalDate } from '../../common/decorators/to-date.decorator';
import { IsObjectId } from '../../common/decorators/is-object-id.decorator';

export class MasterConfigPopulatedDtoV2 {
  @ApiProperty({ example: '507f1f77bcf86cd799439100' })
  id!: string;

  @ApiProperty({ example: 'Employment Type' })
  categoryName!: string;

  @ApiProperty({ example: 'EMPLOYMENT_TYPE' })
  categoryCode!: string;

  @ApiProperty({ example: 'Permanent' })
  displayName!: string;

  @ApiProperty({ example: 'permanent' })
  filterCode!: string;
}

// ============================================
// EMPLOYMENT INFO DTOs
// ============================================

export class CreateEmploymentInfoDtoV2 {
  @ApiProperty({ example: '507f1f77bcf86cd799439010' })
  @IsObjectId()
  userId!: string;

  @ApiPropertyOptional({
    example: '507f1f77bcf86cd799439100',
    description: 'ObjectId reference to MasterConfig (categoryCode: EMPLOYMENT_TYPE)',
  })
  @IsOptional()
  @IsObjectId()
  employmentType?: string;

  @ApiProperty({ example: '2024-01-15' })
  @ToDate()
  @IsDate()
  joinDate!: string;

  @ApiPropertyOptional({ example: '2025-01-15' })
  @IsOptional()
  @ToOptionalDate()
  @IsDate()
  exitDate?: string;

  @ApiPropertyOptional({ example: 'Mumbai Office' })
  @IsOptional()
  @IsString()
  workLocation?: string;

  @ApiPropertyOptional({
    example: '507f1f77bcf86cd799439101',
    description: 'ObjectId reference to MasterConfig (categoryCode: WORK_MODE)',
  })
  @IsOptional()
  @IsObjectId()
  workMode?: string;
}

export class UpdateEmploymentInfoDtoV2 {
  @ApiPropertyOptional({
    example: '507f1f77bcf86cd799439100',
    description: 'ObjectId reference to MasterConfig (categoryCode: EMPLOYMENT_TYPE)',
  })
  @IsOptional()
  @IsObjectId()
  employmentType?: string;

  @ApiPropertyOptional({ example: '2025-01-15' })
  @IsOptional()
  @ToOptionalDate()
  @IsDate()
  exitDate?: string;

  @ApiPropertyOptional({ example: 'Mumbai Office' })
  @IsOptional()
  @IsString()
  workLocation?: string;

  @ApiPropertyOptional({
    example: '507f1f77bcf86cd799439101',
    description: 'ObjectId reference to MasterConfig (categoryCode: WORK_MODE)',
  })
  @IsOptional()
  @IsObjectId()
  workMode?: string;
}

export class EmploymentInfoResponseDtoV2 {
  @ApiProperty({ example: '507f1f77bcf86cd799439060' })
  id!: string;

  @ApiProperty({ example: '507f1f77bcf86cd799439010' })
  userId!: string;

  @ApiPropertyOptional({
    type: MasterConfigPopulatedDtoV2,
    description: 'Auto-populated from MasterConfig',
  })
  employmentType?: MasterConfigPopulatedDtoV2;

  @ApiProperty({ example: '2024-01-15T00:00:00.000Z' })
  joinDate!: string;

  @ApiPropertyOptional({ example: '2025-01-15T00:00:00.000Z' })
  exitDate?: string;

  @ApiPropertyOptional({ example: 'Mumbai Office' })
  workLocation?: string;

  @ApiPropertyOptional({
    type: MasterConfigPopulatedDtoV2,
    description: 'Auto-populated from MasterConfig',
  })
  workMode?: MasterConfigPopulatedDtoV2;
}
