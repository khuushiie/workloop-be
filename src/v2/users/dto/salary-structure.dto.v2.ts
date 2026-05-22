import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsDate, IsNumber, IsOptional } from 'class-validator';
import { ToDate } from '../../common/decorators/to-date.decorator';
import { IsObjectId } from '../../common/decorators/is-object-id.decorator';

// ============================================
// SALARY STRUCTURE DTOs
// ============================================

export class CreateSalaryStructureDtoV2 {
  @ApiProperty({ example: '507f1f77bcf86cd799439010' })
  @IsObjectId()
  userId!: string;

  @ApiPropertyOptional({ example: 50000 })
  @IsOptional()
  @IsNumber()
  basicSalary?: number;

  @ApiPropertyOptional({ example: 1200000 })
  @IsOptional()
  @IsNumber()
  ctc?: number;

  @ApiPropertyOptional({ example: 20000 })
  @IsOptional()
  @IsNumber()
  houseRentAllowance?: number;

  @ApiPropertyOptional({ example: 5000 })
  @IsOptional()
  @IsNumber()
  transportAllowance?: number;

  @ApiPropertyOptional({ example: 2500 })
  @IsOptional()
  @IsNumber()
  medicalAllowance?: number;

  @ApiPropertyOptional({ example: 10000 })
  @IsOptional()
  @IsNumber()
  specialAllowance?: number;

  @ApiPropertyOptional({ example: 20000 })
  @IsOptional()
  @IsNumber()
  variablePay?: number;

  @ApiPropertyOptional({ example: 12 })
  @IsOptional()
  @IsNumber()
  pfPercentage?: number;

  @ApiPropertyOptional({ example: 200 })
  @IsOptional()
  @IsNumber()
  professionalTax?: number;

  @ApiPropertyOptional({ example: 10 })
  @IsOptional()
  @IsNumber()
  tdsPercentage?: number;

  @ApiProperty({ example: '2024-04-01' })
  @ToDate()
  @IsDate()
  effectiveFrom!: string;
}

export class UpdateSalaryStructureDtoV2 {
  @ApiPropertyOptional({ example: 50000 })
  @IsOptional()
  @IsNumber()
  basicSalary?: number;

  @ApiPropertyOptional({ example: 1200000 })
  @IsOptional()
  @IsNumber()
  ctc?: number;

  @ApiPropertyOptional({ example: 20000 })
  @IsOptional()
  @IsNumber()
  houseRentAllowance?: number;

  @ApiPropertyOptional({ example: 5000 })
  @IsOptional()
  @IsNumber()
  transportAllowance?: number;

  @ApiPropertyOptional({ example: 2500 })
  @IsOptional()
  @IsNumber()
  medicalAllowance?: number;

  @ApiPropertyOptional({ example: 10000 })
  @IsOptional()
  @IsNumber()
  specialAllowance?: number;

  @ApiPropertyOptional({ example: 20000 })
  @IsOptional()
  @IsNumber()
  variablePay?: number;

  @ApiPropertyOptional({ example: 12 })
  @IsOptional()
  @IsNumber()
  pfPercentage?: number;

  @ApiPropertyOptional({ example: 200 })
  @IsOptional()
  @IsNumber()
  professionalTax?: number;

  @ApiPropertyOptional({ example: 10 })
  @IsOptional()
  @IsNumber()
  tdsPercentage?: number;
}

export class SalaryStructureResponseDtoV2 {
  @ApiProperty({ example: '507f1f77bcf86cd799439070' })
  id!: string;

  @ApiProperty({ example: '507f1f77bcf86cd799439010' })
  userId!: string;

  @ApiProperty({ example: 50000 })
  basicSalary!: number;

  @ApiProperty({ example: 1200000 })
  ctc!: number;

  @ApiProperty({ example: 20000 })
  houseRentAllowance!: number;

  @ApiProperty({ example: 5000 })
  transportAllowance!: number;

  @ApiProperty({ example: 2500 })
  medicalAllowance!: number;

  @ApiProperty({ example: 10000 })
  specialAllowance!: number;

  @ApiProperty({ example: 20000 })
  variablePay!: number;

  @ApiProperty({ example: 12 })
  pfPercentage!: number;

  @ApiProperty({ example: 200 })
  professionalTax!: number;

  @ApiProperty({ example: 10 })
  tdsPercentage!: number;

  @ApiProperty({ example: '2024-04-01T00:00:00.000Z' })
  effectiveFrom!: string;
}
