import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';

/**
 * Query DTO for leave balance report (paginated, active employees only).
 */
export class LeaveBalanceReportQueryDtoV2 {
  @ApiPropertyOptional({
    description: 'Page number (1-based)',
    example: 1,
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
    default: 10,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 10;

  @ApiPropertyOptional({
    description: 'Year for balance calculation (default: current year)',
    example: 2026,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(2000)
  @Max(2100)
  year?: number;

  @ApiPropertyOptional({
    description: 'Search by first name, last name, or full name (case-insensitive)',
    example: 'John',
  })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({
    description: 'Filter by department (master config ID)',
    example: '507f1f77bcf86cd799439012',
  })
  @IsOptional()
  @IsString()
  department?: string;
}

/**
 * Leave balance entry: label from master config and value (available = credited - used).
 */
export class LeaveBalanceEntryDtoV2 {
  @ApiProperty({
    description: 'Leave type label (displayName from master config)',
  })
  label!: string;

  @ApiProperty({
    description: 'Available balance (credited - used). 0 if no transaction exists.',
  })
  value!: number;
}

/**
 * Single row in the leave balance report.
 */
export class LeaveBalanceReportItemDtoV2 {
  @ApiProperty({ description: 'Full name (firstName + lastName)' })
  fullName!: string;

  @ApiProperty({ description: 'Employee ID' })
  employeeId!: string;

  @ApiProperty({ description: 'Work email' })
  workEmail!: string;

  @ApiProperty({ description: 'Department name (from master config)' })
  departmentName!: string;

  @ApiProperty({
    description:
      'Leave balances: label from master config and value (available). 0 if no value exists.',
    type: [LeaveBalanceEntryDtoV2],
  })
  leaveBalances!: LeaveBalanceEntryDtoV2[];

  @ApiProperty({
    description: 'Count of leave requests in pending status',
    example: 2,
  })
  pendingRequests!: number;

  @ApiProperty({
    description:
      'Total balance (sum of available across all leave types after subtracting applied/approved)',
    example: 15.5,
  })
  totalBalance!: number;
}

/**
 * Paginated response for leave balance report.
 */
export class LeaveBalanceReportResponseDtoV2 {
  @ApiProperty({
    description: 'Report rows (active employees only)',
    type: [LeaveBalanceReportItemDtoV2],
  })
  data!: LeaveBalanceReportItemDtoV2[];

  @ApiProperty({
    description: 'Total number of active employees matching the report',
  })
  total!: number;

  @ApiProperty({ description: 'Current page' })
  page!: number;

  @ApiProperty({ description: 'Items per page' })
  limit!: number;

  @ApiProperty({ description: 'Total pages' })
  totalPages!: number;

  @ApiPropertyOptional({ description: 'Year used for balance calculation' })
  year?: number;
}
