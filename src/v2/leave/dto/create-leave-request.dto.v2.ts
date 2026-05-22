import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDate,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ToDate } from '../../common/decorators/to-date.decorator';
import { IsObjectId } from '../../common/decorators/is-object-id.decorator';
import { LeaveTransactionType } from '../schemas/leave-transaction.schema.v2';

/**
 * DTO for creating a leave request
 */
export class CreateLeaveRequestDtoV2 {
  @ApiProperty({
    description: 'Leave type ObjectId (ref to MasterConfig)',
    example: '507f1f77bcf86cd799439011',
  })
  @IsNotEmpty()
  @IsObjectId()
  leaveType!: string;

  @ApiProperty({
    description: 'Start date of leave (UTC)',
    example: '2026-01-25T00:00:00.000Z',
  })
  @IsNotEmpty()
  @ToDate()
  @IsDate()
  startDate!: Date;

  @ApiProperty({
    description: 'End date of leave (UTC)',
    example: '2026-01-27T00:00:00.000Z',
  })
  @IsNotEmpty()
  @ToDate()
  @IsDate()
  endDate!: Date;

  @ApiProperty({
    description: 'Number of leave days',
    example: 3,
    minimum: 0.5,
  })
  @IsNotEmpty()
  @IsNumber()
  @Min(0.5)
  days!: number;

  @ApiProperty({
    description: 'Reason for leave',
    example: 'Family vacation',
    maxLength: 1000,
  })
  @IsNotEmpty()
  @IsString()
  @MaxLength(1000)
  reason!: string;

  @ApiPropertyOptional({
    description: 'Is this a half-day leave?',
    default: false,
  })
  @IsOptional()
  @IsBoolean()
  isHalfDay?: boolean;

  @ApiPropertyOptional({
    description: 'Which half of the day (only if isHalfDay is true)',
    enum: ['first_half', 'second_half'],
  })
  @IsOptional()
  @IsEnum(['first_half', 'second_half'])
  halfDayType?: 'first_half' | 'second_half';
}

/**
 * DTO for crediting leave manually (admin).
 * Supports multiple users; month and year indicate for which period the balance was credited.
 */
export class CreditLeaveDtoV2 {
  @ApiProperty({
    description: 'User IDs to credit leave (one or more)',
    example: ['696e2714760453d88d4e9c54'],
    type: [String],
  })
  @IsArray()
  @ArrayMinSize(1)
  @IsObjectId({ each: true })
  userIds!: string[];

  @ApiProperty({
    description: 'Leave type ObjectId (ref to MasterConfig, e.g. earned)',
    example: '507f1f77bcf86cd799439012',
  })
  @IsNotEmpty()
  @IsObjectId()
  leaveType!: string;

  @ApiProperty({
    description: 'Number of days to credit',
    example: 0.5,
    minimum: 0.5,
  })
  @IsNotEmpty()
  @IsNumber()
  @Min(0.5)
  credited!: number;

  @ApiPropertyOptional({
    description: 'When the credit was applied (ISO date string)',
    example: '2026-02-07T12:51:09.307Z',
  })
  @IsOptional()
  @ToDate()
  @IsDate()
  creditedOn?: Date;

  @ApiProperty({
    description: 'Month (1-12) for which this balance was credited',
    example: 2,
    minimum: 1,
    maximum: 12,
  })
  @IsNotEmpty()
  @IsNumber()
  @Min(1)
  @Max(12)
  month!: number;

  @ApiProperty({
    description: 'Year for which this balance was credited',
    example: 2026,
  })
  @IsNotEmpty()
  @IsNumber()
  @Min(2000)
  year!: number;

  @ApiPropertyOptional({
    description: 'Reason for manual credit',
    example: 'Compensatory off',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

/**
 * DTO for debiting leave manually (admin).
 * Supports multiple users; month and year indicate for which period the balance was debited.
 */
export class DebitLeaveDtoV2 {
  @ApiProperty({
    description: 'User IDs to debit leave (one or more)',
    example: ['696e2714760453d88d4e9c54'],
    type: [String],
  })
  @IsArray()
  @ArrayMinSize(1)
  @IsObjectId({ each: true })
  userIds!: string[];

  @ApiProperty({
    description: 'Leave type ObjectId (ref to MasterConfig)',
    example: '507f1f77bcf86cd799439012',
  })
  @IsNotEmpty()
  @IsObjectId()
  leaveType!: string;

  @ApiProperty({
    description: 'Number of days to debit',
    example: 0.5,
    minimum: 0.5,
  })
  @IsNotEmpty()
  @IsNumber()
  @Min(0.5)
  debited!: number;

  @ApiPropertyOptional({
    description: 'When the debit was applied (ISO date string)',
    example: '2026-02-07T12:51:09.307Z',
  })
  @IsOptional()
  @ToDate()
  @IsDate()
  debitedOn?: Date;

  @ApiProperty({
    description: 'Month (1-12) for which this balance was debited',
    example: 2,
    minimum: 1,
    maximum: 12,
  })
  @IsNotEmpty()
  @IsNumber()
  @Min(1)
  @Max(12)
  month!: number;

  @ApiProperty({
    description: 'Year for which this balance was debited',
    example: 2026,
  })
  @IsNotEmpty()
  @IsNumber()
  @Min(2000)
  year!: number;

  @ApiPropertyOptional({
    description: 'Reason for manual debit',
    example: 'Adjustment',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class LeaveTransactionDtoV2 {
  @ApiProperty({
    description: 'Type of transaction: credit adds leave balance, debit deducts it',
    enum: LeaveTransactionType,
    example: LeaveTransactionType.CREDIT,
  })
  @IsNotEmpty()
  @IsEnum(LeaveTransactionType)
  transactionType!: LeaveTransactionType;

  @ApiProperty({
    description: 'User IDs to apply the transaction to (one or more)',
    example: ['696e2714760453d88d4e9c54'],
    type: [String],
  })
  @IsArray()
  @ArrayMinSize(1)
  @IsObjectId({ each: true })
  userIds!: string[];

  @ApiProperty({
    description: 'Leave type ObjectId (ref to MasterConfig)',
    example: '507f1f77bcf86cd799439012',
  })
  @IsNotEmpty()
  @IsObjectId()
  leaveType!: string;

  @ApiProperty({
    description: 'Number of days to credit or debit',
    example: 0.5,
    minimum: 0.5,
  })
  @IsNotEmpty()
  @IsNumber()
  @Min(0.5)
  days!: number;

  @ApiPropertyOptional({
    description: 'When the transaction was applied (ISO date string)',
    example: '2026-02-07T12:51:09.307Z',
  })
  @IsOptional()
  @ToDate()
  @IsDate()
  transactionOn?: Date;

  @ApiProperty({
    description: 'Month (1-12) for which this balance applies',
    example: 2,
    minimum: 1,
    maximum: 12,
  })
  @IsNotEmpty()
  @IsNumber()
  @Min(1)
  @Max(12)
  month!: number;

  @ApiProperty({
    description: 'Year for which this balance applies',
    example: 2026,
  })
  @IsNotEmpty()
  @IsNumber()
  @Min(2000)
  year!: number;

  @ApiPropertyOptional({
    description: 'Reason for the transaction',
    example: 'Compensatory off / Adjustment',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
