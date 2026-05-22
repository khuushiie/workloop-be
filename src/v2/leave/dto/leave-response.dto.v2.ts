import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/**
 * Response DTO for leave request
 */
export class LeaveRequestResponseDtoV2 {
  @ApiProperty({ description: 'Leave request ID' })
  id!: string;

  @ApiProperty({ description: 'User ID' })
  userId!: string;

  @ApiPropertyOptional({ description: 'User full name' })
  userName?: string;

  @ApiPropertyOptional({ description: 'Employee ID' })
  employeeId?: string;

  @ApiProperty({ description: 'Leave type ID' })
  leaveType!: string;

  @ApiPropertyOptional({ description: 'Leave type display name' })
  leaveTypeName?: string;

  @ApiProperty({ description: 'Start date (UTC)' })
  startDate!: Date;

  @ApiProperty({ description: 'End date (UTC)' })
  endDate!: Date;

  @ApiProperty({ description: 'Number of days' })
  days!: number;

  @ApiProperty({ description: 'Reason for leave' })
  reason!: string;

  @ApiPropertyOptional({
    description: 'Present and true only when leave is half-day; omitted when full-day',
  })
  isHalfDay?: boolean;

  @ApiPropertyOptional({
    description: 'Half day type (only when isHalfDay is true)',
  })
  halfDayType?: string;

  @ApiProperty({
    description: 'Current status',
  })
  status!: string;

  @ApiPropertyOptional({ description: 'Human-readable status label' })
  statusLabel?: string;

  @ApiPropertyOptional({
    description: 'IDs of current approvers',
    type: [String],
  })
  currentActorIds?: string[];

  @ApiPropertyOptional({
    description:
      'Name of the current approver group (e.g. L1 Managers), derived from the active workflow step',
  })
  currentActorName?: string;

  @ApiPropertyOptional({ description: 'Approved by user ID' })
  approvedBy?: string;

  @ApiPropertyOptional({ description: 'Approved by user name' })
  approvedByName?: string;

  @ApiPropertyOptional({ description: 'Approval date' })
  approvedDate?: Date;

  @ApiPropertyOptional({ description: 'Rejection reason' })
  rejectionReason?: string;

  @ApiPropertyOptional({ description: 'Department (ID)' })
  department?: string;

  @ApiPropertyOptional({ description: 'Department name' })
  departmentName?: string;

  @ApiPropertyOptional({
    description: 'Reporting manager user ID (of the leave applicant)',
  })
  reportingManagerId?: string;

  @ApiPropertyOptional({ description: 'Reporting manager full name' })
  reportingManagerName?: string;

  @ApiPropertyOptional({
    description: 'Functional manager user ID (of the leave applicant)',
  })
  functionalManagerId?: string;

  @ApiPropertyOptional({ description: 'Functional manager full name' })
  functionalManagerName?: string;

  @ApiPropertyOptional({ description: 'Applied date (when leave was applied)' })
  appliedDate?: Date;

  @ApiProperty({ description: 'Created at' })
  createdAt!: Date;

  @ApiProperty({ description: 'Updated at' })
  updatedAt!: Date;
}

/**
 * Response DTO for leave balance
 */
export class LeaveBalanceResponseDtoV2 {
  @ApiProperty({ description: 'Leave type ID' })
  leaveType!: string;

  @ApiProperty({ description: 'Leave type display name' })
  leaveTypeName!: string;

  @ApiProperty({
    description: 'Leave type filter code (e.g., lwp, flexi_weekend)',
  })
  leaveTypeCode!: string;

  @ApiProperty({ description: 'Total credited days' })
  credited!: number;

  @ApiProperty({ description: 'Total used days' })
  used!: number;

  @ApiProperty({ description: 'Pending days (in pending requests)' })
  pending!: number;

  @ApiProperty({ description: 'Available balance' })
  available!: number;

  @ApiPropertyOptional({
    description: 'Year when balance is per-year; omitted for all-time balance',
  })
  year?: number;
}

/**
 * Response DTO for leave balance summary
 */
export class LeaveBalanceSummaryResponseDtoV2 {
  @ApiProperty({ description: 'User ID' })
  userId!: string;

  @ApiPropertyOptional({
    description: 'Year when balance is per-year; omitted for all-time balance',
  })
  year?: number;

  @ApiProperty({
    description: 'Balance per leave type',
    type: [LeaveBalanceResponseDtoV2],
  })
  balances!: LeaveBalanceResponseDtoV2[];
}

/**
 * Response DTO for paginated leave requests
 */
export class LeaveRequestListResponseDtoV2 {
  @ApiProperty({
    description: 'List of leave requests',
    type: [LeaveRequestResponseDtoV2],
  })
  data!: LeaveRequestResponseDtoV2[];

  @ApiProperty({ description: 'Total count' })
  total!: number;

  @ApiProperty({ description: 'Current page' })
  page!: number;

  @ApiProperty({ description: 'Items per page' })
  limit!: number;

  @ApiProperty({ description: 'Total pages' })
  totalPages!: number;
}
