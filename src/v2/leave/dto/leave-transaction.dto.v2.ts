import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsNumber, IsOptional, IsString, Min } from 'class-validator';
import { IsObjectId } from '../../common/decorators/is-object-id.decorator';
import { LeaveTransactionType } from '../schemas';

/**
 * Query DTO for leave transactions
 */
export class LeaveTransactionQueryDtoV2 {
  @ApiPropertyOptional({
    description: 'Page number',
    example: 1,
    default: 1,
  })
  @IsOptional()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({
    description: 'Items per page',
    example: 10,
    default: 10,
  })
  @IsOptional()
  @Min(1)
  limit?: number = 10;

  @ApiPropertyOptional({
    description: 'User ID to filter by',
    example: '507f1f77bcf86cd799439011',
  })
  @IsOptional()
  @IsObjectId()
  userId?: string;

  @ApiPropertyOptional({
    description: 'Leave type ID to filter by',
    example: '507f1f77bcf86cd799439012',
  })
  @IsOptional()
  @IsObjectId()
  leaveType?: string;

  @ApiPropertyOptional({
    description: 'Year to filter by',
    example: 2024,
  })
  @IsOptional()
  @IsNumber()
  year?: number;

  @ApiPropertyOptional({
    description: 'Month to filter by (1-12)',
    example: 1,
  })
  @IsOptional()
  @IsNumber()
  @Min(1)
  month?: number;

  @ApiPropertyOptional({
    description: 'Search query for user name',
    example: 'John',
  })
  @IsOptional()
  @IsString()
  search?: string;
}

/**
 * Response DTO for a single leave transaction
 */
export class LeaveTransactionResponseDtoV2 {
  @ApiProperty({
    description: 'Transaction ID',
    example: '507f1f77bcf86cd799439011',
  })
  id!: string;

  @ApiProperty({
    description: 'Transaction type',
    example: 'credit',
    enum: LeaveTransactionType,
  })
  type!: LeaveTransactionType;

  @ApiProperty({
    description: 'User ID or populated user object',
    example: '507f1f77bcf86cd799439011',
  })
  userId!: string | any;

  @ApiProperty({
    description: 'Leave type ID or populated leave type object',
    example: '507f1f77bcf86cd799439012',
  })
  leaveType!: string | any;

  @ApiProperty({
    description: 'Number of days',
    example: 2.5,
  })
  days!: number;

  @ApiPropertyOptional({
    description: 'Transaction reason',
    example: 'Monthly accrual',
  })
  reason?: string;

  @ApiPropertyOptional({
    description: 'Month',
    example: 1,
  })
  month?: number;

  @ApiPropertyOptional({
    description: 'Year',
    example: 2024,
  })
  year?: number;

  @ApiPropertyOptional({
    description: 'Created by user ID or populated user object (who created this transaction)',
    example: '507f1f77bcf86cd799439013',
  })
  createdBy?: string | any;

  @ApiProperty({
    description: 'Creation timestamp',
    example: '2024-01-15T10:30:00.000Z',
  })
  createdAt!: Date;

  @ApiProperty({
    description: 'Last update timestamp',
    example: '2024-01-15T10:30:00.000Z',
  })
  updatedAt!: Date;
}

/**
 * Response DTO for a formatted leave transaction (with populated fields)
 */
export class FormattedLeaveTransactionResponseDtoV2 {
  @ApiProperty({
    description: 'Transaction ID',
    example: '507f1f77bcf86cd799439011',
  })
  id!: string;

  @ApiProperty({
    description: 'Transaction type',
    example: 'credit',
    enum: LeaveTransactionType,
  })
  type!: LeaveTransactionType;

  @ApiProperty({
    description: 'Full name of the user',
    example: 'John Doe',
  })
  fullName!: string;

  @ApiPropertyOptional({
    description: 'Same as fullName (backward compatibility)',
    example: 'John Doe',
  })
  userName?: string;

  @ApiProperty({
    description: 'Name of the leave type',
    example: 'Casual Leave',
  })
  leaveTypeName!: string;

  @ApiProperty({
    description: 'Number of days',
    example: 2,
  })
  days!: number;

  @ApiPropertyOptional({
    description: 'Month (1-12)',
    example: 1,
  })
  month?: number;

  @ApiPropertyOptional({
    description: 'Year',
    example: 2025,
  })
  year?: number;

  @ApiPropertyOptional({
    description: 'Reason for the transaction',
    example: 'Monthly credit allocation',
  })
  reason?: string;

  @ApiProperty({
    description: 'Creation timestamp',
    example: '2024-01-15T10:30:00.000Z',
  })
  createdAt!: Date;

  @ApiPropertyOptional({
    description: 'Name of the user who created the transaction',
    example: 'Admin User',
  })
  createdBy?: string | null;
}

/**
 * Response DTO for paginated leave transactions
 */
export class LeaveTransactionListResponseDtoV2 {
  @ApiProperty({
    description: 'List of transactions',
    type: [LeaveTransactionResponseDtoV2],
  })
  data!: LeaveTransactionResponseDtoV2[];

  @ApiProperty({
    description: 'Total number of transactions',
    example: 100,
  })
  total!: number;

  @ApiProperty({
    description: 'Current page number',
    example: 1,
  })
  page!: number;

  @ApiProperty({
    description: 'Items per page',
    example: 10,
  })
  limit!: number;

  @ApiProperty({
    description: 'Total number of pages',
    example: 10,
  })
  totalPages!: number;
}

/**
 * Response DTO for paginated formatted leave transactions
 */
export class FormattedLeaveTransactionListResponseDtoV2 {
  @ApiProperty({
    description: 'List of formatted transactions',
    type: [FormattedLeaveTransactionResponseDtoV2],
  })
  data!: FormattedLeaveTransactionResponseDtoV2[];

  @ApiProperty({
    description: 'Total number of transactions',
    example: 100,
  })
  total!: number;

  @ApiProperty({
    description: 'Current page number',
    example: 1,
  })
  page!: number;

  @ApiProperty({
    description: 'Items per page',
    example: 10,
  })
  limit!: number;

  @ApiProperty({
    description: 'Total number of pages',
    example: 10,
  })
  totalPages!: number;
}

/**
 * DTO for creating a debit transaction (Admin only)
 */
export class CreateDebitDtoV2 {
  @ApiProperty({
    description: 'User ID to debit leave from',
    example: '507f1f77bcf86cd799439011',
  })
  @IsNotEmpty()
  @IsObjectId()
  userId!: string;

  @ApiProperty({
    description: 'Leave type ObjectId',
    example: '507f1f77bcf86cd799439012',
  })
  @IsNotEmpty()
  @IsObjectId()
  leaveType!: string;

  @ApiProperty({
    description: 'Number of days to debit',
    example: 1.5,
  })
  @IsNotEmpty()
  @IsNumber()
  @Min(0.5)
  days!: number;

  @ApiPropertyOptional({
    description: 'Reason for debit',
    example: 'Manual adjustment for absence',
  })
  @IsOptional()
  @IsString()
  reason?: string;
}
